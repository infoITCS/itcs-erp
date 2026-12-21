import { http } from "@/lib/http.ts";
import type { ApiSuccess } from "@/types/api.ts";
import type { Page } from "../sales/shared.tsx";

export const INVENTORY_PERMISSIONS = {
  read: "inventory:read",
  create: "inventory:create",
  manage: "inventory:manage",
} as const;

export interface InventoryUnitOfMeasure {
  code?: string | null;
  name?: string | null;
}

export interface InventoryProductOption {
  id: string;
  code?: string | null;
  name: string;
  unitOfMeasure?: string | InventoryUnitOfMeasure | null;
  trackInventory?: boolean;
}

export interface StockItem {
  id?: string;
  productId: string;
  product?: InventoryProductOption | null;
  productCode?: string | null;
  productName?: string | null;
  quantity?: string;
  quantityOnHand?: string;
  availableQuantity?: string;
  reservedQuantity?: string;
  committedQuantity?: string;
  location?: string | null;
  warehouse?: string | null;
  unitOfMeasure?: string | InventoryUnitOfMeasure | null;
  updatedAt?: string;
}

export interface InventoryMovement {
  id: string;
  productId: string;
  product?: InventoryProductOption | null;
  productCode?: string | null;
  productName?: string | null;
  movementType?: string;
  type?: string;
  quantity: string;
  direction?: string;
  balanceAfter?: string | null;
  location?: string | null;
  reference?: string | null;
  referenceType?: string | null;
  reason?: string | null;
  source?: string | null;
  createdAt?: string;
  createdBy?: { id: string; firstName?: string; lastName?: string; email?: string } | null;
}

export interface InventoryOption {
  value: string;
  label: string;
}

export interface InventoryFormOptions {
  products: InventoryProductOption[];
  locations: InventoryOption[];
  reasons: InventoryOption[];
  movementTypes: InventoryOption[];
}

export interface InventoryAdjustmentWrite {
  productId: string;
  quantity: string;
  location?: string;
  reason?: string;
}

function data<T>(promise: Promise<{ data: ApiSuccess<T> }>): Promise<T> {
  return promise.then((response) => response.data.data as T);
}

export function listStock(params: Record<string, string | number | boolean | undefined>): Promise<Page<StockItem>> {
  return data(http.get<ApiSuccess<Page<StockItem>>>("/api/v1/inventory/stock", { params }));
}

export function listInventoryMovements(params: Record<string, string | number | boolean | undefined>): Promise<Page<InventoryMovement>> {
  return data(http.get<ApiSuccess<Page<InventoryMovement>>>("/api/v1/inventory/movements", { params }));
}

export function getInventoryFormOptions(): Promise<InventoryFormOptions> {
  return data(http.get<ApiSuccess<InventoryFormOptions>>("/api/v1/inventory/form-options"));
}

export function createInventoryAdjustment(body: InventoryAdjustmentWrite): Promise<InventoryMovement> {
  const reason = body.reason?.trim() ?? "";
  if (reason.length < 3 || reason.length > 500) {
    throw new Error("Enter a reason with 3 to 500 characters.");
  }
  return data(http.post("/api/v1/inventory/adjustments", body));
}

export interface DeliveryNoteLine {
  id: string;
  productId: string;
  productCode: string | null;
  productName: string;
  quantity: string;
  notes: string | null;
}

export interface DeliveryNote {
  id: string;
  deliveryNumber: string;
  salesOrderId: string | null;
  customerId: string;
  deliveryDate: string;
  location: string;
  carrier: string | null;
  trackingNumber: string | null;
  notes: string | null;
  status: "DRAFT" | "DISPATCHED" | "DELIVERED" | "VOID";
  dispatchedAt: string | null;
  deliveredAt: string | null;
  customer?: { id: string; customerNumber: string; displayName: string };
  salesOrder?: { id: string; salesOrderNumber: string; status: string } | null;
  lines?: DeliveryNoteLine[];
  _count?: { lines: number };
}

export interface PickingListLine {
  id: string;
  productId: string;
  productCode: string | null;
  productName: string;
  requestedQty: string;
  pickedQty: string;
  binLocation: string | null;
}

export interface PickingList {
  id: string;
  pickingNumber: string;
  salesOrderId: string | null;
  customerId: string | null;
  pickDate: string;
  location: string;
  notes: string | null;
  status: "DRAFT" | "PICKING" | "PACKED" | "COMPLETED" | "CANCELLED";
  customer?: { id: string; displayName: string } | null;
  salesOrder?: { id: string; salesOrderNumber: string } | null;
  lines?: PickingListLine[];
  _count?: { lines: number };
}

export interface InventoryCountLine {
  id: string;
  productId: string;
  productCode: string | null;
  productName: string;
  systemQty: string;
  countedQty: string;
  varianceQty: string;
  notes: string | null;
}

export interface InventoryCountSheet {
  id: string;
  sheetNumber: string;
  countDate: string;
  location: string;
  notes: string | null;
  status: "DRAFT" | "POSTED" | "VOID";
  postedAt: string | null;
  lines?: InventoryCountLine[];
  _count?: { lines: number };
}

export function listDeliveryNotes(params: Record<string, string | number | undefined>): Promise<Page<DeliveryNote>> {
  return data(http.get<ApiSuccess<Page<DeliveryNote>>>("/api/v1/deliveries", { params }));
}

export function getDeliveryFormOptions(): Promise<{
  customers: Array<{ id: string; customerNumber: string; displayName: string }>;
  products: Array<{ id: string; code: string; name: string; trackInventory: boolean }>;
  salesOrders: Array<{
    id: string;
    salesOrderNumber: string;
    customerId: string;
    lines: Array<{ productId: string | null; productCode: string | null; productName: string; quantity: string }>;
  }>;
}> {
  return data(http.get("/api/v1/deliveries/form-options"));
}

export function createDeliveryNote(payload: {
  customerId: string;
  salesOrderId?: string;
  deliveryDate?: string;
  location?: string;
  carrier?: string;
  trackingNumber?: string;
  notes?: string;
  lines: Array<{ productId: string; quantity: string; notes?: string }>;
}): Promise<DeliveryNote> {
  return data(http.post("/api/v1/deliveries", payload));
}

export function dispatchDeliveryNote(id: string): Promise<DeliveryNote> {
  return data(http.post(`/api/v1/deliveries/${id}/dispatch`));
}

export function deliverDeliveryNote(id: string): Promise<DeliveryNote> {
  return data(http.post(`/api/v1/deliveries/${id}/deliver`));
}

export function listPickingLists(params: Record<string, string | number | undefined>): Promise<Page<PickingList>> {
  return data(http.get<ApiSuccess<Page<PickingList>>>("/api/v1/inventory/picking-lists", { params }));
}

export function createPickingList(payload: {
  salesOrderId?: string;
  customerId?: string;
  pickDate?: string;
  location?: string;
  notes?: string;
  lines: Array<{ productId: string; requestedQty: string; binLocation?: string }>;
}): Promise<PickingList> {
  return data(http.post("/api/v1/inventory/picking-lists", payload));
}

export function updatePickingListStatus(id: string, status: PickingList["status"]): Promise<PickingList> {
  return data(http.post(`/api/v1/inventory/picking-lists/${id}/status`, { status }));
}

export function listCountSheets(params: Record<string, string | number | undefined>): Promise<Page<InventoryCountSheet>> {
  return data(http.get<ApiSuccess<Page<InventoryCountSheet>>>("/api/v1/inventory/count-sheets", { params }));
}

export function createCountSheet(payload: {
  countDate?: string;
  location?: string;
  notes?: string;
  lines: Array<{ productId: string; countedQty: string; notes?: string }>;
}): Promise<InventoryCountSheet> {
  return data(http.post("/api/v1/inventory/count-sheets", payload));
}

export function postCountSheet(id: string): Promise<InventoryCountSheet> {
  return data(http.post(`/api/v1/inventory/count-sheets/${id}/post`));
}

export function listInventoryEntries(params: Record<string, string | number | undefined>): Promise<Page<InventoryMovement>> {
  return data(http.get<ApiSuccess<Page<InventoryMovement>>>("/api/v1/inventory/entries", { params }));
}

export function createInventoryEntry(body: InventoryAdjustmentWrite): Promise<InventoryMovement> {
  return data(http.post("/api/v1/inventory/entries", body));
}

export function listInventoryWithdrawals(params: Record<string, string | number | undefined>): Promise<Page<InventoryMovement>> {
  return data(http.get<ApiSuccess<Page<InventoryMovement>>>("/api/v1/inventory/withdrawals", { params }));
}

export function createInventoryWithdrawal(body: InventoryAdjustmentWrite): Promise<InventoryMovement> {
  return data(http.post("/api/v1/inventory/withdrawals", body));
}
