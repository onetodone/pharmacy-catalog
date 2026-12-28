import { ConfigService } from '@nestjs/config'

/** The seller named on invoices. */
export interface Company {
  name: string
  address: string
  taxId: string
  email: string
}

/** Company details from the `COMPANY_*` variables, with fictional defaults for a demo. */
export function resolveCompany(config: ConfigService): Company {
  // An empty variable counts as unset, like a commented-out one.
  const read = (key: string, fallback: string) => config.get<string>(key)?.trim() || fallback
  return {
    name: read('COMPANY_NAME', 'Pharmacy Catalog Inc.'),
    address: read('COMPANY_ADDRESS', '100 Market Street, Springfield'),
    taxId: read('COMPANY_TAX_ID', '00-0000000'),
    email: read('COMPANY_EMAIL', 'billing@pharmacy-catalog.example'),
  }
}
