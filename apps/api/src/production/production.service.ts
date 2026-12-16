import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ProductionLineStatus } from '@prisma/client';
import { PERMISSIONS } from '@orgflow/shared';
import { AuditService } from '../audit/audit.service';
import { AuthActor } from '../common/types/auth-context';
import { PolicyService } from '../policy/policy.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ProductionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policyService: PolicyService,
    private readonly auditService: AuditService,
  ) {}

  async getBoard(actor: AuthActor, lineId?: string, shiftId?: string) {
    const scope = this.policyService.assertPermission(actor, PERMISSIONS.PRODUCTION_VIEW);

    const lineWhere =
      scope === 'company'
        ? { deletedAt: null, ...(lineId ? { id: lineId } : {}) }
        : scope === 'subtree'
          ? { deletedAt: null, inChargeId: actor.id, ...(lineId ? { id: lineId } : {}) }
          : { deletedAt: null, departmentId: actor.departmentId, ...(lineId ? { id: lineId } : {}) };

    const [lines, shifts, targets, outputs, inspections] = await Promise.all([
      this.prisma.productionLine.findMany({
        where: lineWhere,
        orderBy: { code: 'asc' },
        include: {
          inCharge: { select: { id: true, fullName: true } },
        },
      }),
      this.prisma.shift.findMany({ where: { deletedAt: null }, orderBy: { code: 'asc' } }),
      this.prisma.productionTarget.findMany({
        where: {
          deletedAt: null,
          ...(lineId ? { productionLineId: lineId } : {}),
          ...(shiftId ? { shiftId } : {}),
        },
        orderBy: { targetDate: 'desc' },
        take: 50,
      }),
      this.prisma.productionOutput.findMany({
        where: {
          deletedAt: null,
          ...(scope === 'self' ? { operatorId: actor.id } : {}),
          ...(lineId ? { productionLineId: lineId } : {}),
          ...(shiftId ? { shiftId } : {}),
        },
        orderBy: { recordedAt: 'desc' },
        take: 100,
        include: {
          operator: { select: { id: true, fullName: true } },
          productionLine: { select: { id: true, code: true, name: true } },
          shift: { select: { id: true, code: true, name: true } },
        },
      }),
      this.prisma.inspection.findMany({
        where: {
          deletedAt: null,
          ...(lineId ? { productionLineId: lineId } : {}),
        },
        orderBy: { inspectedAt: 'desc' },
        take: 50,
        include: {
          defects: { where: { deletedAt: null } },
        },
      }),
    ]);

    const lineMetrics = lines.map((line) => {
      const lineTargets = targets.filter((t) => t.productionLineId === line.id);
      const lineOutputs = outputs.filter((o) => o.productionLineId === line.id);
      const lineInspections = inspections.filter((i) => i.productionLineId === line.id);

      const targetUnits = lineTargets.reduce((s, t) => s + t.targetUnits, 0);
      const actualUnits = lineOutputs.reduce((s, o) => s + o.unitsProduced, 0);
      const scrapUnits = lineOutputs.reduce((s, o) => s + o.scrapUnits, 0);
      const passCount = lineInspections.filter((i) => i.result === 'PASS').length;
      const passRate =
        lineInspections.length > 0
          ? Math.round((passCount / lineInspections.length) * 1000) / 10
          : 100;

      return {
        ...line,
        targetUnits,
        actualUnits,
        scrapUnits,
        attainmentPct: targetUnits > 0 ? Math.round((actualUnits / targetUnits) * 1000) / 10 : 100,
        qcPassRatePct: passRate,
      };
    });

    return { lines: lineMetrics, shifts, outputs, inspections };
  }

  async updateLineStatus(actor: AuthActor, lineId: string, status: ProductionLineStatus) {
    this.policyService.assertPermission(actor, PERMISSIONS.PRODUCTION_MANAGE);
    const line = await this.prisma.productionLine.findFirst({
      where: { id: lineId, deletedAt: null },
    });
    if (!line) throw new NotFoundException('Production line not found');

    const scope = this.policyService.getScope(actor, PERMISSIONS.PRODUCTION_MANAGE);
    if (scope !== 'company' && line.departmentId !== actor.departmentId) {
      throw new ForbiddenException('Cannot modify production line in another department');
    }

    const updated = await this.prisma.productionLine.update({
      where: { id: lineId },
      data: { status },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'PRODUCTION_LINE_STATUS_UPDATED',
      resourceType: 'production_line',
      resourceId: lineId,
      departmentId: line.departmentId,
      before: { status: line.status },
      after: { status },
    });

    return updated;
  }

  async recordOutput(
    actor: AuthActor,
    input: {
      productionLineId: string;
      shiftId: string;
      unitsProduced: number;
      scrapUnits: number;
      notes?: string;
    },
  ) {
    this.policyService.assertPermission(actor, PERMISSIONS.PRODUCTION_VIEW);
    const line = await this.prisma.productionLine.findFirst({
      where: { id: input.productionLineId, deletedAt: null },
    });
    if (!line) throw new NotFoundException('Production line not found');

    const scope = this.policyService.getScope(actor, PERMISSIONS.PRODUCTION_VIEW);
    if (scope !== 'company' && line.departmentId !== actor.departmentId) {
      throw new ForbiddenException('Cross-department production logging denied');
    }

    const output = await this.prisma.productionOutput.create({
      data: {
        productionLineId: input.productionLineId,
        shiftId: input.shiftId,
        operatorId: actor.id,
        unitsProduced: input.unitsProduced,
        scrapUnits: input.scrapUnits,
        notes: input.notes ?? null,
        createdBy: actor.id,
      },
      include: {
        productionLine: { select: { code: true, name: true } },
        shift: { select: { code: true, name: true } },
      },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'PRODUCTION_OUTPUT_RECORDED',
      resourceType: 'production_output',
      resourceId: output.id,
      departmentId: line.departmentId,
      after: { unitsProduced: input.unitsProduced, scrapUnits: input.scrapUnits },
    });

    return output;
  }
}
