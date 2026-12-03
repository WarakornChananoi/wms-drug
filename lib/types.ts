export type ID = string

export type BranchType = "main" | "sub"

export interface Pharmacy {
  id: ID
  code: string
  name: string
  shortName: string
  description?: string
  address: string
  phone: string
  email?: string
  color: string
  /** logo image: a public path (e.g. /logos/x.svg) or an uploaded data URL; null/undefined = no logo */
  logo?: string | null
  active: boolean
  createdAt: string
}

export interface Branch {
  id: ID
  pharmacyId: ID
  code: string
  name: string
  shortName: string
  type: BranchType
  address: string
  district: string
  province: string
  lat: number
  lng: number
  phone: string
  manager: string
  openHours: string
  /** logo image: a public path (e.g. /logos/x.svg) or an uploaded data URL; null/undefined = no logo */
  logo?: string | null
  active: boolean
  createdAt: string
  lastStockUpdateAt: string | null
}

export type DosageForm =
  | "tablet"
  | "capsule"
  | "syrup"
  | "injection"
  | "cream"
  | "drops"
  | "inhaler"
  | "iv"
  | "sachet"
  | "suppository"
  | "patch"
  | "pen"

export type StorageCondition = "room" | "cold" | "controlled"

export type CategoryKey =
  | "analgesic"
  | "antibiotic"
  | "antidiabetic"
  | "cardiovascular"
  | "lipid"
  | "respiratory"
  | "gastro"
  | "anticoagulant"
  | "vitamin"
  | "derm"
  | "eye"
  | "hormone"
  | "cns"
  | "fluid"
  | "emergency"
  | "antihistamine"

export interface Drug {
  id: ID
  pharmacyId: ID
  code: string
  genericName: string
  thaiName: string
  category: CategoryKey
  form: DosageForm
  strength: string
  unit: string
  packSize: number
  packUnit: string
  cost: number
  price: number
  reorderPoint: number
  maxStock: number
  storage: StorageCondition
  highAlert: boolean
  controlled: boolean
  manufacturer: string
  barcode: string
  color: string
  image: string | null
  description: string
  active: boolean
  createdAt: string
  updatedAt: string
}

/** Per-branch stocking settings for a drug */
export interface BranchItem {
  id: ID
  branchId: ID
  drugId: ID
  min: number
  max: number
  location: string
}

export interface StockLot {
  id: ID
  branchId: ID
  drugId: ID
  lotNo: string
  expiryDate: string
  qty: number
  cost: number
  receivedAt: string
  source: "supplier" | "transfer" | "adjust"
  refId?: string | null
}

export type TxType =
  | "receive"
  | "transfer_out"
  | "transfer_in"
  | "dispense"
  | "adjust"
  | "dispose"

export interface StockTx {
  id: ID
  branchId: ID
  drugId: ID
  lotNo: string
  type: TxType
  qty: number
  refId?: string | null
  note?: string
  by: ID
  at: string
}

export type ReqStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "shipped"
  | "received"
  | "cancelled"

export interface ReqLot {
  lotNo: string
  expiryDate: string
  qty: number
  cost: number
}

export interface ReqItem {
  drugId: ID
  requestedQty: number
  approvedQty?: number | null
  shippedQty?: number | null
  receivedQty?: number | null
  lots?: ReqLot[]
  note?: string
}

export interface ReqEvent {
  status: ReqStatus | "created"
  at: string
  by: ID
  note?: string
}

export interface Requisition {
  id: ID
  code: string
  pharmacyId: ID
  fromBranchId: ID
  toBranchId: ID
  priority: "normal" | "urgent"
  status: ReqStatus
  items: ReqItem[]
  note?: string
  createdBy: ID
  createdAt: string
  updatedAt: string
  history: ReqEvent[]
}

export interface StockUpdateItem {
  drugId: ID
  systemQty: number
  qty: number
}

export interface StockUpdate {
  id: ID
  pharmacyId: ID
  branchId: ID
  type: "dispense" | "count"
  at: string
  by: ID
  items: StockUpdateItem[]
  itemCount: number
  totalQty: number
  note?: string
}

export type Permission =
  | "dashboard.view"
  | "monitor.view"
  | "drug.view"
  | "drug.create"
  | "drug.edit"
  | "drug.delete"
  | "inventory.view"
  | "inventory.receive"
  | "inventory.adjust"
  | "inventory.update"
  | "requisition.view"
  | "requisition.create"
  | "requisition.approve"
  | "requisition.ship"
  | "requisition.receive"
  | "alert.view"
  | "report.view"
  | "report.export"
  | "branch.manage"
  | "pharmacy.manage"
  | "user.manage"
  | "role.manage"
  | "settings.manage"

export interface Role {
  id: ID
  name: string
  description: string
  scope: "system" | "pharmacy" | "branch"
  permissions: Permission[]
  builtIn: boolean
  color: string
}

export interface User {
  id: ID
  name: string
  email: string
  password: string
  title: string
  roleId: ID
  pharmacyId: ID | null
  branchId: ID | null
  phone: string
  avatarColor: string
  active: boolean
  createdAt: string
  lastLoginAt: string | null
}

export type NotificationLevel = "info" | "success" | "warning" | "critical"

export interface AppNotification {
  id: ID
  pharmacyId: ID
  branchId: ID
  type: "requisition" | "stock" | "update" | "system"
  level: NotificationLevel
  title: string
  message: string
  link?: string
  createdAt: string
  readBy: ID[]
}

export interface Settings {
  expiryWarnDays: number
  expiryCriticalDays: number
  staleUpdateDays: number
}

export interface Database {
  version: number
  seededAt: string
  pharmacies: Pharmacy[]
  branches: Branch[]
  drugs: Drug[]
  branchItems: BranchItem[]
  lots: StockLot[]
  transactions: StockTx[]
  requisitions: Requisition[]
  stockUpdates: StockUpdate[]
  roles: Role[]
  users: User[]
  notifications: AppNotification[]
  settings: Settings
  counters: { requisition: number; lot: number }
}
