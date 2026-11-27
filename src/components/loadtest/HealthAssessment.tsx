import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Download, FileBarChart, XCircle } from 'lucide-react'
import type { LoadTestRun } from '@/data/types'
import { useCurrentUser } from '@/store/useAppStore'
import { loadTestPath } from '@/lib/paths'
import { cn } from '@/lib/utils'
import { LoadHealthBadge, StatusBadge } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'

const BAR = { healthy: 'border-l-teal', warning: 'border-l-tangerine', insufficient: 'border-l-red' } as const

/** Health and bottlenecks for a finished run. Upgrades live in UpgradeRecommendation. */
export function HealthAssessment({ run, onDownload, showReportLink = true }: { run: LoadTestRun; onDownload?: () => void; showReportLink?: boolean }) {
  const user = useCurrentUser()
  const a = run.assessment
  if (!a || !run.summary || !user) return null

  return (
    <section className={cn('card border-l-4 p-6', BAR[a.health])} aria-label="Infrastructure health assessment">
      <div className="flex flex-col gap-5">
        <div>
          <p className="eyebrow">Infrastructure health</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <LoadHealthBadge health={a.health} />
            {run.status === 'stopped' && <StatusBadge status="stopped" label="Based on a partial run" />}
          </div>
          <h3 className="mt-2 font-heading text-h2 text-text-primary">{a.headline}</h3>
        </div>

        {a.bottlenecks.length > 0 ? (
          <div>
            <p className="eyebrow mb-2">{a.health === 'insufficient' ? 'Bottlenecks' : 'What to watch'}</p>
            <ul className="flex flex-col gap-2">
              {a.bottlenecks.map((b, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-text-primary">
                  {b.severity === 'critical' ? <XCircle className="mt-0.5 size-4 shrink-0 text-red-text" aria-hidden /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-status-pending-fg" aria-hidden />}
                  <span>
                    <span className="sr-only">{b.severity === 'critical' ? 'Critical: ' : 'Warning: '}</span>
                    {b.text}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-text-primary">
            <CheckCircle2 className="size-4 text-teal" aria-hidden /> No bottlenecks. Response times, errors, CPU and memory all stayed within limits.
          </p>
        )}

        {(onDownload || showReportLink) && (
        <div className="flex flex-wrap gap-2">
          {onDownload && (
            <Button variant="secondary" onClick={onDownload}>
              <Download /> Download report
            </Button>
          )}
          {showReportLink && (
            <Button asChild variant="secondary">
              <Link to={loadTestPath(user.role, run.id)}>
                <FileBarChart /> Open full report
              </Link>
            </Button>
          )}
        </div>
        )}
      </div>
    </section>
  )
}
