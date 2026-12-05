import { Clock, Globe, MapPin, MessageCircle, Phone } from 'lucide-react'
import { Card } from '@/components/ui'

export type OrgPublic = { name: string; phone: string | null; address: string | null; about: string | null; whatsapp?: string | null; facebook?: string | null; map_link?: string | null; hours?: string | null }

/** «عن النشاط»: how to reach the activity and the branch. */
export default function OrgCard({ org }: { org: OrgPublic }) {
  const wa = org.whatsapp?.replace(/\D/g, '').replace(/^0/, '20')
  const links = [
    org.phone && { href: `tel:${org.phone}`, label: org.phone, icon: <Phone className="size-4" />, ltr: true },
    wa && { href: `https://wa.me/${wa}`, label: 'واتساب النشاط', icon: <MessageCircle className="size-4" /> },
    org.map_link && { href: org.map_link, label: 'المكان على الخريطة', icon: <MapPin className="size-4" /> },
    org.facebook && { href: org.facebook, label: 'صفحة فيسبوك', icon: <Globe className="size-4" /> },
  ].filter(Boolean) as { href: string; label: string; icon: React.ReactNode; ltr?: boolean }[]
  return (
    <Card>
      <p className="text-xs font-semibold text-muted">عن النشاط</p>
      <p className="mt-1 font-bold">{org.name}</p>
      {org.about && <p className="mt-1 whitespace-pre-line text-sm text-muted">{org.about}</p>}
      {org.hours && (
        <p className="mt-2 flex items-start gap-1.5 whitespace-pre-line text-sm">
          <Clock className="mt-0.5 size-4 shrink-0 text-muted" /> {org.hours}
        </p>
      )}
      {org.address && (
        <p className="mt-2 flex items-start gap-1.5 text-sm">
          <MapPin className="mt-0.5 size-4 shrink-0 text-muted" /> {org.address}
        </p>
      )}
      {links.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {links.map((l) => (
            <a key={l.href} href={l.href} target={l.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer"
               className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-semibold text-brand-700 hover:bg-surface">
              {l.icon} <span dir={l.ltr ? 'ltr' : undefined}>{l.label}</span>
            </a>
          ))}
        </div>
      )}
    </Card>
  )
}
