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

/**
 * Drug master record. Fields follow the columns of the drug list file
 * (รหัสยา, ชื่อยาสามัญ, ชื่อทางการค้า, ประเภทยา, รูปแบบยา, ความแรง, ขนาดบรรจุ, หน่วยนับ,
 * ราคาขาย, วิธีใช้, ISED, ผู้จัดจำหน่าย, ผู้ผลิต, รหัสบาร์โค้ด, สถานะ).
 */
export interface Drug {
  id: ID
  pharmacyId: ID
  /** รหัสยา (item no.) — unique within a pharmacy, the key every import file matches on */
  code: string
  /** ชื่อยาสามัญ (often empty for non-drug items) */
  genericName: string
  /** ชื่อทางการค้า — the main display name */
  tradeName: string
  /** ประเภทยา (free text, e.g. "ยาลดไขมันในเลือด") */
  drugType: string
  /** รูปแบบยา (free text, e.g. "ยาเม็ด") */
  form: string
  /** ความแรง */
  strength: string
  /** ขนาดบรรจุ (text, e.g. "10'S", "60ML") */
  packSize: string
  /** หน่วยนับ — the base unit stock is counted in */
  unit: string
  /**
   * ราคาขายต่อหน่วยนับของคลังกลาง: the current base-unit price from the price file
   * (falls back to the drug list's ราคาขาย column); null = no price yet
   */
  price: number | null
  /** วิธีใช้ */
  usage: string
  ised: string
  /** ผู้จัดจำหน่าย */
  distributor: string
  /** ผู้ผลิต */
  manufacturer: string
  /** รหัสบาร์โค้ด */
  barcode: string
  /** สถานะ from the file (e.g. NORMAL) */
  status: string
  active: boolean
  createdAt: string
  updatedAt: string
}

/** One line of the central (pharmacy-wide) price list — mirrors a row of the price file */
export interface DrugPrice {
  id: ID
  pharmacyId: ID
  drugId: ID
  /** unit of measure; "" = the drug's base unit (หน่วยนับ), otherwise e.g. "กล่อง(50)" */
  uom: string
  minQty: number
  price: number
  /** yyyy-mm-dd; null = no start (in effect from the beginning) */
  startDate: string | null
  /** yyyy-mm-dd inclusive; null = open ended */
  endDate: string | null
  salesType: string
  salesCode: string
}

/** Selling price a branch has accepted for a drug + unit (copied from the central price after review) */
export interface BranchPrice {
  id: ID
  branchId: ID
  drugId: ID
  uom: string
  price: number
  updatedAt: string
  updatedBy: ID
}

/** one price a schedule sets: a drug + unit of measure ("" = base unit) */
export interface PriceScheduleLine {
  drugId: ID
  uom: string
  price: number
}

/**
 * A scheduled central price update, kept by the main branch: at `runAt` the central selling prices
 * of `lines` are set (one schedule per date/time; it can be edited until it runs). Schedules saved
 * for a sub branch by earlier versions set that branch's prices instead.
 */
export interface PriceSchedule {
  id: ID
  /** the main branch (earlier versions: a sub branch) */
  branchId: ID
  /** the drugs of `lines` */
  drugIds: ID[]
  /** prices to set; missing on early schedules, which took the central prices in effect at run time */
  lines?: PriceScheduleLine[]
  /** ISO datetime the update runs at */
  runAt: string
  note?: string
  status: "pending" | "done" | "cancelled"
  createdAt: string
  createdBy: ID
  /** when it ran or was cancelled */
  doneAt?: string | null
  /** price lines (drug + unit) the run changed */
  applied?: number
  updatedAt?: string
  updatedBy?: ID
}

export type ImportKind = "drugs" | "prices" | "stock"

export interface ImportIssue {
  /** row number in the file (1-based) */
  row: number
  code: string
  name: string
  level: "error" | "warning"
  /** reason (same text for the same kind of problem, so issues can be grouped) */
  message: string
  /** row specifics, e.g. the bad value */
  detail?: string
}

export interface ImportLog {
  id: ID
  pharmacyId: ID
  /** branch whose stock the file updated (stock files: the main branch) */
  branchId: ID | null
  kind: ImportKind
  fileName: string
  at: string
  by: ID
  /** success = every row imported, partial = some rows skipped, failed = nothing imported */
  status: "success" | "partial" | "failed"
  /** data rows read from the file */
  total: number
  created: number
  updated: number
  unchanged: number
  skipped: number
  issues: ImportIssue[]
  /** why the whole file was rejected */
  error?: string
  /** stock files: Location / Date from the report header */
  location?: string
  reportDate?: string
  /**
   * sub branches chosen at import: price lines set to the central prices at each, and (drug list
   * files) drugs put on each one's stock list
   */
  branchPrices?: { branchId: ID; updated: number; added?: number }[]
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
  /** yyyy-mm-dd; null = unknown (stock imported from a file without expiry dates) */
  expiryDate: string | null
  qty: number
  cost: number
  receivedAt: string
  source: "supplier" | "transfer" | "adjust" | "import"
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
  expiryDate: string | null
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
  /** for an off-list item: why the branch needs it */
  note?: string
  /** the drug was not in the branch's drug list when requested */
  offList?: boolean
  /** central added the drug to the branch's list when approving */
  addedToList?: boolean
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
  | "central.import"
  | "central.assign"
  | "price.review"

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
  type: "requisition" | "stock" | "update" | "system" | "price"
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
  /** central price list (all units + history) */
  prices: DrugPrice[]
  /** prices each branch has accepted */
  branchPrices: BranchPrice[]
  /** scheduled branch price updates */
  priceSchedules: PriceSchedule[]
  importLogs: ImportLog[]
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
