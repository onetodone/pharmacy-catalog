export type Role = 'ADMIN' | 'SUPPLIER' | 'CUSTOMER'
export type OrderStatus =
  'PENDING' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED'
export type PaymentStatus = 'UNPAID' | 'PENDING' | 'PAID' | 'DECLINED'

export interface User {
  id: number
  login: string
  email: string
  name: string
  role: Role
  approved: boolean
  banned: boolean
  avatar: string | null
  phone: string | null
  taxId: string | null
  managerName: string | null
  address: string | null
  createdAt: string
  updatedAt: string
}

export interface Session {
  id: string
  userAgent: string | null
  ipAddress: string | null
  expiresAt: string
  createdAt: string
  updatedAt: string
  isCurrent: boolean
}

export interface Category {
  id: number
  name: string
  createdAt?: string
  _count?: { products: number }
}

export type Manufacturer = Category

export interface Product {
  id: number
  name: string
  code: string
  price: string
  quantity: number
  description: string
  cover: string | null
  archived: boolean
  categoryId: number
  manufacturerId: number
  ownerId: number
  createdAt: string
  updatedAt: string
  category: { id: number; name: string }
  manufacturer: { id: number; name: string }
  owner: { id: number; name: string }
}

/** Product as the API returns it to customers: without the supplier. */
export type CatalogProduct = Omit<Product, 'owner' | 'ownerId'>

export interface OrderItem {
  id: number
  orderId: number
  productId: number
  quantity: number
  price: string
  totalPrice: string
  product: { id: number; name: string; code: string }
}

export interface Order {
  id: number
  code: string
  customerId: number
  supplierId: number
  status: OrderStatus
  paymentStatus: PaymentStatus
  totalPrice: string
  note: string
  createdAt: string
  updatedAt: string
  items: OrderItem[]
  customer: { id: number; name: string; email: string }
  supplier: { id: number; name: string; email: string }
  /** The customer order this one is a part of. Only sent to admins. */
  purchase?: { id: number; code: string }
}

/** Part of a customer's order that is delivered separately. */
export interface Shipment {
  /** Order id, for status changes. */
  id: number
  number: number
  status: OrderStatus
  totalPrice: string
  refundedAt: string | null
  updatedAt: string
  items: OrderItem[]
}

/** Order as a customer sees it: one number, one payment, one or more shipments. */
export interface Purchase {
  id: number
  code: string
  status: OrderStatus
  paymentStatus: PaymentStatus
  note: string
  /** Total of all shipments, cancelled ones included. */
  orderedTotal: string
  /** Total without cancelled shipments. */
  totalPrice: string
  refundedTotal: string
  createdAt: string
  updatedAt: string
  shipments: Shipment[]
}

export type PayoutStatus = 'DUE' | 'PAID'

/** What the company owes or has paid a supplier for one order. */
export interface Payout {
  orderId: number
  orderCode: string
  orderStatus: OrderStatus
  orderedAt: string
  amount: string
  status: PayoutStatus
  paidOutAt: string | null
  /** Only sent to admins. */
  supplier?: { id: number; name: string }
  /** Only sent to admins. */
  purchase?: { id: number; code: string }
}

export interface PayoutSummary {
  supplier: { id: number; name: string }
  dueOrders: number
  dueTotal: string
  paidTotal: string
}

export interface Post {
  id: number
  title: string
  content: string
  authorId: number
  createdAt: string
  updatedAt: string
  author: { id: number; name: string }
}

export interface Paginated<T> {
  data: T[]
  total: number
  page: number
  pageSize: number
  pageCount: number
}

export interface StatsOverview {
  productCount: number
  lowStock: number
  orderCount: number
  ordersByStatus: Record<OrderStatus, number>
  paidRevenue: number
  recentOrders: Array<
    Pick<
      Order,
      'id' | 'code' | 'status' | 'paymentStatus' | 'totalPrice' | 'createdAt'
    > & {
      customer: { name: string }
      supplier: { name: string }
    }
  >
  latestPosts: Post[]
  usersByRole: Partial<Record<Role, number>>
}
