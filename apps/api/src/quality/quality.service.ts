import { Injectable, NotFoundException } from '@nestjs/common';
import { DefectSeverity, InspectionResult, Prisma } from '@prisma/client';
import { PERMISSIONS } from '@orgflow/shared';
import { AuditService } from '../audit/audit.service';
import { AuthActor } from '../common/types/auth-context';
import { PolicyService } from '../policy/policy.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class QualityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policyService: PolicyService,
    private readonly auditService: AuditService,
  ) {}

  async getOverview(actor: AuthActor) {
    this.policyService.assertPermission(actor, PERMISSIONS.QUALITY_INSPECT);
    const [inspections, defects, lines] = await Promise.all([
      this.prisma.inspection.findMany({
        where: { deletedAt: null },
        orderBy: { inspectedAt: 'desc' },
        take: 100,
        include: {
          productionLine: { select: { id: true, code: true, name: true } },
          inspector: { select: { id: true, fullName: true } },
          defects: { where: { deletedAt: null } },
        },
      }),
      this.prisma.defect.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          inspection: {
            select: {
              batchCode: true,
              productionLine: { select: { code: true, name: true } },
            },
          },
        },
      }),
      this.prisma.productionLine.findMany({
        where: { deletedAt: null },
        select: { id: true, code: true, name: true },
      }),
    ]);

    const passCount = inspections.filter((i) => i.result === 'PASS').length;
    const passRatePct =
      inspections.length > 0 ? Math.round((passCount / inspections.length) * 1000) / 10 : 100;

    return {
      summary: {
        totalInspections: inspections.length,
        passRatePct,
        openDefects: defects.filter((d) => !d.resolvedAt).length,
      },
      inspections,
      defects,
      lines,
    };
  }

  async createInspection(
    actor: AuthActor,
    input: {
      productionLineId: string;
      batchCode: string;
      sampleSize: number;
      result: InspectionResult;
      checklistJson: Record<string, unknown>;
      notes?: string;
      defect?: {
        category: string;
        severity: DefectSeverity;
        quantity: number;
        description: string;
        correctiveAction?: string;
      };
    },
  ) {
    this.policyService.assertPermission(actor, PERMISSIONS.QUALITY_INSPECT);
    const line = await this.prisma.productionLine.findFirst({
      where: { id: input.productionLineId, deletedAt: null },
    });
    if (!line) throw new NotFoundException('Production line not found');

    const inspection = await this.prisma.inspection.create({
      data: {
        productionLineId: input.productionLineId,
        inspectorId: actor.id,
        batchCode: input.batchCode,
        sampleSize: input.sampleSize,
        result: input.result,
        checklistJson: input.checklistJson as Prisma.InputJsonValue,
        notes: input.notes ?? null,
        createdBy: actor.id,
        ...(input.defect
          ? {
              defects: {
                create: {
                  category: input.defect.category,
                  severity: input.defect.severity,
                  quantity: input.defect.quantity,
                  description: input.defect.description,
                  correctiveAction: input.defect.correctiveAction ?? null,
                  createdBy: actor.id,
                },
              },
            }
          : {}),
      },
      include: { defects: true },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'QUALITY_INSPECTION_LOGGED',
      resourceType: 'inspection',
      resourceId: inspection.id,
      departmentId: line.departmentId,
      after: { batchCode: input.batchCode, result: input.result },
    });

    return inspection;
  }

  async resolveDefect(actor: AuthActor, defectId: string, correctiveAction: string) {
    this.policyService.assertPermission(actor, PERMISSIONS.QUALITY_MANAGE);
    const defect = await this.prisma.defect.findFirst({
      where: { id: defectId, deletedAt: null },
    });
    if (!defect) throw new NotFoundException('Defect not found');

    return this.prisma.defect.update({
      where: { id: defectId },
      data: { correctiveAction, resolvedAt: new Date() },
    });
  }
}
