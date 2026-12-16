import { Injectable, NotFoundException } from '@nestjs/common';
import { AttendanceStatus, LeaveStatus } from '@prisma/client';
import { PERMISSIONS } from '@orgflow/shared';
import { AuditService } from '../audit/audit.service';
import { AuthActor } from '../common/types/auth-context';
import { PolicyService } from '../policy/policy.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class HrService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policyService: PolicyService,
    private readonly auditService: AuditService,
  ) {}

  async getOverview(actor: AuthActor) {
    const canViewHr = this.policyService.hasPermission(actor, PERMISSIONS.HR_VIEW);
    const attScope = this.policyService.assertPermission(actor, PERMISSIONS.ATTENDANCE_VIEW);
    const userWhere = await this.policyService.buildUserScopeWhere(
      actor,
      canViewHr ? PERMISSIONS.HR_VIEW : PERMISSIONS.ATTENDANCE_VIEW,
    );

    const [directory, reportingLines, attendance, leaveRequests] = await Promise.all([
      this.prisma.user.findMany({
        where: userWhere,
        orderBy: { fullName: 'asc' },
        select: {
          id: true,
          email: true,
          fullName: true,
          status: true,
          department: { select: { id: true, code: true, name: true } },
          designation: { select: { id: true, title: true } },
          profile: {
            select: {
              employeeCode: true,
              joiningDate: true,
              employmentType: true,
              phone: true,
            },
          },
        },
      }),
      canViewHr
        ? this.prisma.reportingLine.findMany({
            where: { deletedAt: null, validTo: null },
            include: {
              subordinate: { select: { id: true, fullName: true } },
              manager: { select: { id: true, fullName: true } },
            },
          })
        : Promise.resolve([]),
      this.prisma.attendance.findMany({
        where: {
          deletedAt: null,
          ...(attScope === 'company'
            ? {}
            : attScope === 'department'
              ? { user: { departmentId: actor.departmentId, deletedAt: null } }
              : { userId: actor.id }),
        },
        orderBy: { workDate: 'desc' },
        take: 100,
        include: { user: { select: { id: true, fullName: true } } },
      }),
      this.prisma.leaveRequest.findMany({
        where: {
          deletedAt: null,
          ...(attScope === 'company'
            ? {}
            : attScope === 'department'
              ? { user: { departmentId: actor.departmentId, deletedAt: null } }
              : { userId: actor.id }),
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          user: { select: { id: true, fullName: true } },
          approver: { select: { id: true, fullName: true } },
        },
      }),
    ]);

    return { directory, reportingLines, attendance, leaveRequests };
  }

  async checkIn(actor: AuthActor) {
    this.policyService.assertPermission(actor, PERMISSIONS.ATTENDANCE_VIEW);
    const now = new Date();
    const workDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

    return this.prisma.attendance.upsert({
      where: { userId_workDate: { userId: actor.id, workDate } },
      update: { checkIn: now, status: AttendanceStatus.PRESENT },
      create: {
        userId: actor.id,
        workDate,
        checkIn: now,
        status: AttendanceStatus.PRESENT,
        createdBy: actor.id,
      },
    });
  }

  async checkOut(actor: AuthActor) {
    this.policyService.assertPermission(actor, PERMISSIONS.ATTENDANCE_VIEW);
    const now = new Date();
    const workDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

    const existing = await this.prisma.attendance.findUnique({
      where: { userId_workDate: { userId: actor.id, workDate } },
    });
    if (!existing) throw new NotFoundException('No check-in found for today (UTC)');

    return this.prisma.attendance.update({
      where: { id: existing.id },
      data: { checkOut: now },
    });
  }

  async requestLeave(
    actor: AuthActor,
    input: { leaveType: string; startDate: string; endDate: string; reason: string },
  ) {
    this.policyService.assertPermission(actor, PERMISSIONS.ATTENDANCE_VIEW);
    return this.prisma.leaveRequest.create({
      data: {
        userId: actor.id,
        leaveType: input.leaveType,
        startDate: new Date(input.startDate),
        endDate: new Date(input.endDate),
        reason: input.reason,
        status: LeaveStatus.PENDING,
        createdBy: actor.id,
      },
    });
  }

  async reviewLeave(actor: AuthActor, leaveId: string, approved: boolean) {
    this.policyService.assertPermission(actor, PERMISSIONS.LEAVE_MANAGE);
    const leave = await this.prisma.leaveRequest.findFirst({
      where: { id: leaveId, deletedAt: null },
      include: { user: { select: { id: true, departmentId: true } } },
    });
    if (!leave) throw new NotFoundException('Leave request not found');

    await this.policyService.assertCanAccessUser(actor, PERMISSIONS.LEAVE_MANAGE, leave.user);

    const status = approved ? LeaveStatus.APPROVED : LeaveStatus.REJECTED;
    const updated = await this.prisma.leaveRequest.update({
      where: { id: leaveId },
      data: { status, approverId: actor.id, approvedAt: new Date() },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: approved ? 'HR_LEAVE_APPROVED' : 'HR_LEAVE_REJECTED',
      resourceType: 'leave_request',
      resourceId: leaveId,
      departmentId: leave.user.departmentId,
    });

    return updated;
  }
}
