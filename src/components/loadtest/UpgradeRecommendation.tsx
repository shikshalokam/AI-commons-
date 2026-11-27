import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowUpRight, CheckCircle2, RotateCcw, Wrench, XCircle } from 'lucide-react'
import type { EnvRequest, Environment, LoadRecommendation, LoadTestRun, Role } from '@/data/types'
import { useAppStore, useCurrentUser } from '@/store/useAppStore'
import { formatInt, formatNumber } from '@/lib/format'
import { improvementText, maxUnits } from '@/lib/loadtest'
import { envPath, loadTestPath, requestPath } from '@/lib/paths'
import { cn } from '@/lib/utils'
import { LoadHealthBadge, StatusBadge, Tag } from '@/components/shared/StatusBadge'
import { BudgetCapWarning, useSpecBudget } from '@/components/shared/BudgetCapWarning'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Textarea } from '@/components/ui/input'
import { RadioCardItem, RadioGroup } from '@/components/ui/controls'

const BAR = { healthy: 'border-l-teal', warning: 'border-l-tangerine', insufficient: 'border-l-red' } as const

const signed = (n: number) => (n > 0 ? `+₹${formatInt(n)}` : n < 0 ? `−₹${formatInt(-n)}` : '₹0')

/** Current vs recommended setup, row by row. */
function comparisonRows(run: LoadTestRun, env: Environment, rec: LoadRecommendation): [string, string, string][] {
  const cur = env.spec
  const next = rec.spec
  const k8s = cur.loadTest?.platform === 'kubernetes'
  const units = (sp: typeof cur) => `${sp.instanceCount}${k8s && sp.loadTest?.scaling.nodeAutoscaling ? ` (scales to ${maxUnits({ instanceCount: sp.instanceCount, scaling: sp.loadTest.scaling, platform: 'kubernetes' })})` : ''}`
  return [
    ['Instance', `${cur.instance.name} (${formatNumber(cur.instance.vcpu)} vCPU · ${cur.instance.ramGb} GB)`, `${next.instance.name} (${formatNumber(next.instance.vcpu)} vCPU · ${next.instance.ramGb} GB)`],
    [k8s ? 'Nodes' : 'Instances', units(cur), units(next)],
    ...(k8s && cur.loadTest && next.loadTest
      ? ([
          ['Pods', `${cur.loadTest.scaling.minPods}–${cur.loadTest.scaling.maxPods} at ${cur.loadTest.scaling.hpaCpuPct}% CPU`, `${next.loadTest.scaling.minPods}–${next.loadTest.scaling.maxPods} at ${next.loadTest.scaling.hpaCpuPct}% CPU`],
          ['Pod size', `${cur.loadTest.scaling.podVcpu} vCPU · ${cur.loadTest.scaling.podRamGb} GB`, `${next.loadTest.scaling.podVcpu} vCPU · ${next.loadTest.scaling.podRamGb} GB`],
        ] as [string, string, string][])
      : []),
    ['Monthly cost', `${formatInt(run.infra.monthlyCost)} credits`, `${formatInt(run.infra.monthlyCost + rec.extraMonthlyCost)} credits (${signed(rec.extraMonthlyCost)})`],
  ]
}

function ComparisonTable({ rows }: { rows: [string, string, string][] }) {
  return (
    <div className="overflow-x-auto rounded-control border border-border">
      <table className="w-full min-w-[480px] text-sm" aria-label="Current and recommended setup">
        <thead className="bg-bg-subtle text-left text-caption text-text-secondary">
          <tr>
            <th className="px-3 py-2 font-semibold">
              <span className="sr-only">Setting</span>
            </th>
            <th className="px-3 py-2 font-semibold">Current</th>
            <th className="px-3 py-2 font-semibold">Recommended</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map(([k, a, b]) => (
            <tr key={k}>
              <th scope="row" className="px-3 py-2 text-left font-normal text-text-secondary">
                {k}
              </th>
              <td className="px-3 py-2 text-text-primary">{a}</td>
              <td className={cn('px-3 py-2', a !== b ? 'font-semibold text-indigo-text' : 'text-text-primary')}>{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Target vs achieved for each pass criterion the run measured. */
function CapacityGap({ run }: { run: LoadTestRun }) {
  const c = run.config
  const s = run.summary!
  const items: { label: string; target: string; achieved: string; met: boolean }[] = [
    { label: 'Response time (p95)', target: `under ${formatInt(c.targetP95Ms)} ms`, achieved: `${formatInt(s.peakP95)} ms`, met: s.peakP95 <= c.targetP95Ms },
    { label: 'Errors', target: `under ${c.maxErrorPct}%`, achieved: `${s.errorPct.toFixed(1)}%`, met: s.errorPct <= c.maxErrorPct },
    ...(c.targetRps > 0 ? [{ label: 'Throughput', target: `at least ${formatInt(c.targetRps)} req/s`, achieved: `${formatInt(s.peakRps)} req/s`, met: s.peakRps >= c.targetRps * 0.9 }] : []),
    { label: 'Users within target', target: `${formatInt(s.peakUsers)} users`, achieved: `${formatInt(s.maxUsersWithinTarget)} users`, met: s.maxUsersWithinTarget >= s.peakUsers },
  ]
  return (
    <div>
      <p className="eyebrow mb-2">Capacity gap</p>
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {items.map((i) => (
          <div key={i.label} className="rounded-control border border-border px-3 py-2.5">
            <dt className="text-caption text-text-secondary">{i.label}</dt>
            <dd className="mt-1 flex items-center gap-1.5 text-sm">
              {i.met ? <CheckCircle2 className="size-4 shrink-0 text-indigo-text" aria-hidden /> : <XCircle className="size-4 shrink-0 text-red-text" aria-hidden />}
              <span className={cn('tabular font-semibold', i.met ? 'text-text-primary' : 'text-red-text')}>{i.achieved}</span>
              <span className="sr-only">{i.met ? '(met)' : '(missed)'}</span>
            </dd>
            <dd className="text-caption text-text-muted">Target {i.target}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

type Step = { label: string; state: 'done' | 'current' | 'todo' | 'stopped' }

function trailSteps(request: EnvRequest): Step[] {
  const viaTenantAdmin = request.raisedByRole !== 'tenant_admin'
  const labels = ['Requested', ...(viaTenantAdmin ? ['Tenant Admin review'] : []), 'Super Admin approval', 'Applied']
  const reviewAt = 1
  const approvalAt = viaTenantAdmin ? 2 : 1
  const at: Record<string, number> = {
    submitted: reviewAt,
    resubmitted: reviewAt,
    under_review: reviewAt,
    escalated: approvalAt,
    approved: labels.length,
  }
  const stopped = ['changes_requested', 'rejected', 'cancelled'].includes(request.status)
  // A stop happens at whichever review step the request had reached.
  const stopAt = request.history.some((e) => e.status === 'escalated') ? approvalAt : reviewAt
  const current = stopped ? stopAt : (at[request.status] ?? reviewAt)
  return labels.map((label, i) => ({ label, state: i < current ? 'done' : i === current ? (stopped ? 'stopped' : 'current') : 'todo' }))
}

function ApprovalTrail({ request }: { request: EnvRequest }) {
  const steps = trailSteps(request)
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <p className="eyebrow">Approval</p>
        <StatusBadge status={request.status} />
      </div>
      <ol className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-0" aria-label="Upgrade approval steps">
        {steps.map((st, i) => (
          <li key={st.label} className="flex items-center gap-2 sm:flex-1">
            <span
              className={cn(
                'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                st.state === 'done' && 'bg-indigo text-white dark:bg-indigo-text dark:text-bg-page',
                st.state === 'current' && 'border-2 border-indigo text-indigo-text dark:border-indigo-text',
                st.state === 'stopped' && 'bg-red text-white',
                st.state === 'todo' && 'border border-border-strong text-text-muted',
              )}
              aria-hidden
            >
              {st.state === 'done' ? <CheckCircle2 className="size-3.5" /> : st.state === 'stopped' ? <XCircle className="size-3.5" /> : i + 1}
            </span>
            <span className={cn('text-sm', st.state === 'current' || st.state === 'stopped' ? 'font-semibold text-text-primary' : st.state === 'done' ? 'text-text-primary' : 'text-text-muted')}>
              {st.label}
              <span className="sr-only">
                {st.state === 'done' ? ' (done)' : st.state === 'current' ? ' (in progress)' : st.state === 'stopped' ? ' (stopped here)' : ' (not started)'}
              </span>
            </span>
            {i < steps.length - 1 && <span className="mx-3 hidden h-px flex-1 bg-border-strong sm:block" aria-hidden />}
          </li>
        ))}
      </ol>
    </div>
  )
}

/** The one next step this person can take on the request, if any. */
function requestAction(role: Role, request: EnvRequest): { label: string; primary: boolean } | null {
  if (role === 'qa') return null
  if (role === 'tenant_admin' && ['submitted', 'resubmitted', 'under_review'].includes(request.status)) return { label: 'Review request', primary: true }
  if (role === 'super_admin' && request.status === 'escalated') return { label: 'Review and approve', primary: true }
  return { label: 'See the request', primary: false }
}

/** Centralised infrastructure upgrade recommendation for a finished run: the gap, the options, and where the upgrade stands. */
export function UpgradeRecommendation({ run, env, primary = false }: { run: LoadTestRun; env: Environment | undefined; primary?: boolean }) {
  const user = useCurrentUser()
  const request = useAppStore((s) => (run.upgradeRequestId ? s.requests.find((r) => r.id === run.upgradeRequestId) : undefined))
  const [choice, setChoice] = useState('0')
  const [open, setOpen] = useState(false)
  const a = run.assessment
  const s = run.summary
  if (!a || !s || !user) return null
  const recs = a.recommendations
  const applied = run.appliedChange ?? (request?.status === 'approved' ? request.evidence?.recommendation : undefined)
  const undecided = !request && !applied
  // Show it when something needs fixing (or nothing could), or when an upgrade is already under way.
  if (undecided && (a.health === 'healthy' || (a.health === 'warning' && recs.length === 0))) return null

  const chosen = recs[Number(choice)] ?? recs[0]
  const canAct = undecided && !!env && ['active', 'stopped'].includes(env.status) && recs.length > 0
  const superAdmin = user.role === 'super_admin'
  const why = a.bottlenecks.find((b) => b.severity === 'critical') ?? a.bottlenecks[0]
  const title = applied ? `Applied: ${applied}` : request ? `Requested: ${request.evidence?.recommendation ?? 'infrastructure change'}` : (recs[0]?.title ?? 'No automatic fix found')
  const action = request ? requestAction(user.role, request) : null

  return (
    <section className={cn('card border-l-4 p-6', BAR[a.health])} aria-label="Infrastructure upgrade recommendation">
      <div className="flex flex-col gap-5">
        <div>
          <p className="eyebrow">Infrastructure upgrade recommendation</p>
          <h3 className="mt-2 font-heading text-h3 text-text-primary">{title}</h3>
          {why && (
            <p className="mt-1 text-sm text-text-secondary">
              {a.health === 'insufficient' ? 'This setup couldn’t handle the expected load. ' : 'This setup is close to its limits. '}
              {why.text}
            </p>
          )}
        </div>

        {a.health !== 'healthy' && <CapacityGap run={run} />}

        {undecided && recs.length === 0 && (
          <p className="flex items-start gap-2 rounded-control bg-bg-subtle px-3 py-2.5 text-sm text-text-primary">
            <Wrench className="mt-0.5 size-4 shrink-0 text-indigo-text" aria-hidden />
            No change to instance size, count or scaling fixes this on its own. Check the application itself, or talk to your Tenant Admin about a different setup.
          </p>
        )}

        {undecided && chosen && env && (
          <>
            <div>
              <p className="eyebrow mb-2">Options</p>
              <RadioGroup value={choice} onValueChange={setChoice} aria-label="Recommended changes" className="gap-2">
                {recs.map((r, i) => (
                  <RadioCardItem
                    key={r.title}
                    value={String(i)}
                    className="card grid grid-cols-1 gap-1 p-3 text-left transition-[border-color] hover:border-border-strong data-[state=checked]:border-2 data-[state=checked]:border-indigo data-[state=checked]:p-[11px] sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-4 dark:data-[state=checked]:border-indigo-text"
                  >
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-text-primary">{r.title}</span>
                        {i === 0 && <Tag className="border-indigo/40 text-indigo-text">Recommended</Tag>}
                        <LoadHealthBadge health={r.expectedHealth} />
                        <Tag>{superAdmin || !r.addsInfrastructure ? 'Applies straight away' : 'Needs approval'}</Tag>
                      </span>
                      <span className="mt-0.5 block text-caption text-text-secondary">{r.detail}</span>
                      <span className="mt-0.5 block text-caption text-text-primary">Expected: {improvementText(r, s)}</span>
                    </span>
                    <span className="tabular text-sm sm:text-right">
                      <span className="block font-semibold text-text-primary">{signed(r.extraMonthlyCost)}</span>
                      <span className="text-caption text-text-muted">a month</span>
                    </span>
                  </RadioCardItem>
                ))}
              </RadioGroup>
            </div>
            <SelectedImpact run={run} env={env} rec={chosen} reviewer={superAdmin || user.role === 'tenant_admin'} />
          </>
        )}

        {request && <ApprovalTrail request={request} />}

        {applied && (
          <p className="rounded-control bg-status-running-bg px-3 py-2.5 text-sm text-status-running-fg">
            Applied “{applied}”.{!superAdmin && ' Run the test again to confirm the difference.'}
          </p>
        )}

        {(canAct || action || (applied && env && !superAdmin)) && (
          <div className="flex flex-wrap gap-2">
            {canAct && (
              <Button variant={primary ? 'primary' : 'secondary'} onClick={() => setOpen(true)}>
                <ArrowUpRight /> {superAdmin ? 'Apply upgrade' : 'Request upgrade'}
              </Button>
            )}
            {request && action && (
              <Button asChild variant={action.primary && primary ? 'primary' : 'secondary'}>
                <Link to={requestPath(user.role, request.id)}>{action.label}</Link>
              </Button>
            )}
            {applied && env && !superAdmin && (
              <Button asChild variant="secondary">
                <Link to={`${envPath(user.role, env.id)}?tab=load`}>
                  <RotateCcw /> Run the test again
                </Link>
              </Button>
            )}
          </div>
        )}
      </div>
      {open && env && <UpgradeRequestDialog run={run} env={env} index={Number(choice)} onOpenChange={setOpen} />}
    </section>
  )
}

function SelectedImpact({ run, env, rec, reviewer }: { run: LoadTestRun; env: Environment; rec: LoadRecommendation; reviewer: boolean }) {
  const budget = useSpecBudget(rec.spec, env.tenantId, env.id)
  return (
    <div className="flex flex-col gap-3">
      <ComparisonTable rows={comparisonRows(run, env, rec)} />
      <BudgetCapWarning check={budget} audience={reviewer ? 'reviewer' : 'requester'} />
    </div>
  )
}

function UpgradeRequestDialog({ run, env, index, onOpenChange }: { run: LoadTestRun; env: Environment; index: number; onOpenChange: (open: boolean) => void }) {
  const user = useCurrentUser()!
  const requestUpgrade = useAppStore((s) => s.requestLoadTestUpgrade)
  const navigate = useNavigate()
  const [why, setWhy] = useState('')
  const [error, setError] = useState<string | null>(null)
  const rec = run.assessment!.recommendations[index]!
  const s = run.summary!
  const superAdmin = user.role === 'super_admin'
  const appliesNow = superAdmin || (!rec.addsInfrastructure && (user.role === 'tenant_admin' || env.ownerId === user.id || !!env.accessUserIds?.includes(user.id)))

  const submit = () => {
    const res = requestUpgrade(run.id, index, why)
    if (res.mode === 'error') return setError(res.error)
    onOpenChange(false)
    if (res.mode === 'applied') {
      toast.success(`Applied “${rec.title}”.`, {
        description: superAdmin ? 'The Tenant Admin and the environment owner have been told.' : 'No new infrastructure was needed. Run the test again to check the difference.',
      })
      return
    }
    toast.success('Upgrade request sent.', { description: user.role === 'tenant_admin' ? 'It went straight to the Super Admin.' : 'Your Tenant Admin reviews it, then the Super Admin approves it.' })
    if (user.role !== 'qa') navigate(requestPath(user.role, res.id))
    else navigate(loadTestPath(user.role, run.id))
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader title={superAdmin ? 'Apply infrastructure upgrade' : appliesNow ? 'Apply recommended change' : 'Request infrastructure upgrade'} description={rec.title} />
        <DialogBody className="flex flex-col gap-5">
          <ComparisonTable rows={comparisonRows(run, env, rec)} />
          <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-[130px_minmax(0,1fr)]">
            <dt className="text-text-secondary">Bottlenecks</dt>
            <dd className="text-text-primary">{run.assessment!.bottlenecks.map((b) => b.text).join(' ')}</dd>
            <dt className="text-text-secondary">Expected</dt>
            <dd className="text-text-primary">{improvementText(rec, s)}</dd>
            <dt className="text-text-secondary">Evidence</dt>
            <dd className="text-text-primary">{superAdmin ? 'This load test is linked in the activity feed.' : 'This load test is linked to the request.'}</dd>
          </dl>
          <Field
            label={superAdmin ? 'Note for the organisation' : 'Why do you need this?'}
            htmlFor="lt-why"
            required
            error={error ?? undefined}
            helper={superAdmin ? 'The Tenant Admin and the environment owner see this.' : 'Your reviewers read this. Mention the rollout or deadline it supports.'}
          >
            <Textarea
              id="lt-why"
              value={why}
              onChange={(e) => {
                setWhy(e.target.value)
                setError(null)
              }}
              placeholder={superAdmin ? 'For example: Applied ahead of the January rollout so the evening peak stays under target.' : 'For example: The assistant goes to 40 districts in January; we expect 100 teachers at once in the evening.'}
              aria-invalid={!!error}
            />
          </Field>
          <p className="text-caption text-text-muted">
            {superAdmin
              ? 'As the Super Admin, this applies straight away. The organisation’s Tenant Admin and the environment owner are told.'
              : appliesNow
                ? 'This change needs no new infrastructure, so it applies straight away.'
                : user.role === 'tenant_admin'
                  ? 'As a Tenant Admin, your request goes straight to the Super Admin.'
                  : 'Your Tenant Admin reviews it, then the Super Admin approves it. The environment keeps its current setup until then.'}
          </p>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
          <Button onClick={submit}>
            <ArrowUpRight /> {superAdmin ? 'Apply upgrade' : appliesNow ? 'Apply change' : 'Send upgrade request'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
