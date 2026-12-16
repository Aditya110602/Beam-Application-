import { Injectable, NotFoundException } from '@nestjs/common';
import { PurchaseOrderStatus } from '@prisma/client';
import { PERMISSIONS } from '@orgflow/shared';
import { AuditService } from '../audit/audit.service';
import { AuthActor } from '../common/types/auth-context';
import { PolicyService } from '../policy/policy.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class OperationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policyService: PolicyService,
    private readonly auditService: AuditService,
  ) {}

  async getOverview(actor: AuthActor) {
    this.policyService.assertPermission(actor, PERMISSIONS.OPERATIONS_VIEW);
    const [vendors, inventoryItems, purchaseOrders] = await Promise.all([
      this.prisma.vendor.findMany({ where: { deletedAt: null }, orderBy: { name: 'asc' } }),
      this.prisma.inventoryItem.findMany({ where: { deletedAt: null }, orderBy: { name: 'asc' } }),
      this.prisma.purchaseOrder.findMany({
        where: { deletedAt: null },
        orderBy: { orderDate: 'desc' },
        take: 100,
        include: { vendor: { select: { id: true, code: true, name: true } } },
      }),
    ]);

    const lowStockItems = inventoryItems.filter((i) => i.quantity <= i.reorderLevel);
    return { vendors, inventoryItems, lowStockItems, purchaseOrders };
  }

  async createVendor(
    actor: AuthActor,
    input: { code: string; name: string; contactEmail?: string | null; phone?: string | null },
  ) {
    this.policyService.assertPermission(actor, PERMISSIONS.OPERATIONS_MANAGE);
    return this.prisma.vendor.create({
      data: {
        code: input.code.toUpperCase(),
        name: input.name,
        contactEmail: input.contactEmail ?? null,
        phone: input.phone ?? null,
        createdBy: actor.id,
      },
    });
  }

  async createInventoryItem(
    actor: AuthActor,
    input: {
      sku: string;
      name: string;
      category: string;
      quantity: number;
      reorderLevel: number;
      unit: string;
      location?: string;
    },
  ) {
    this.policyService.assertPermission(actor, PERMISSIONS.OPERATIONS_MANAGE);
    return this.prisma.inventoryItem.create({
      data: {
        sku: input.sku.toUpperCase(),
        name: input.name,
        category: input.category,
        quantity: input.quantity,
        reorderLevel: input.reorderLevel,
        unit: input.unit,
        location: input.location ?? null,
        createdBy: actor.id,
      },
    });
  }

  async createPurchaseOrder(
    actor: AuthActor,
    input: {
      poNumber: string;
      vendorId: string;
      totalAmount: number;
      expectedDate?: string | null;
      notes?: string;
    },
  ) {
    this.policyService.assertPermission(actor, PERMISSIONS.OPERATIONS_MANAGE);
    const vendor = await this.prisma.vendor.findFirst({
      where: { id: input.vendorId, deletedAt: null },
    });
    if (!vendor) throw new NotFoundException('Vendor not found');

    const po = await this.prisma.purchaseOrder.create({
      data: {
        poNumber: input.poNumber.toUpperCase(),
        vendorId: input.vendorId,
        totalAmount: input.totalAmount,
        expectedDate: input.expectedDate ? new Date(input.expectedDate) : null,
        status: PurchaseOrderStatus.ORDERED,
        notes: input.notes ?? null,
        createdBy: actor.id,
      },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'OPS_PO_CREATED',
      resourceType: 'purchase_order',
      resourceId: po.id,
      departmentId: actor.departmentId,
    });

    return po;
  }
}
