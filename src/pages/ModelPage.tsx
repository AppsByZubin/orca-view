// Model: what the scoring model is, how good it is, and (re)training it.
import { AlertTriangle, Play } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { useHealth, useModel, useModelFeatures, useTrain } from '@/api/hooks'
import { Meter, Panel, Segmented, Stat, StateMessage, Tag } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { dateTimeIST, num, pct } from '@/lib/format'

// Metric keys ORCA's trainer writes, with how to read them.
const METRICS: { key: string; label: string; hint: string; fmt: (v: number) => string }[] = [
  { key: 'roc_auc', label: 'ROC AUC', hint: '0.5 = coin flip, higher is better', fmt: (v) => v.toFixed(3) },
  { key: 'accuracy', label: 'Accuracy', hint: 'compare with base rate', fmt: (v) => pct(v) },
  { key: 'base_rate', label: 'Base rate', hint: 'share of winners in test set', fmt: (v) => pct(v) },
  { key: 'brier', label: 'Brier score', hint: 'probability error, lower is better', fmt: (v) => v.toFixed(3) },
  { key: 'log_loss', label: 'Log loss', hint: 'lower is better', fmt: (v) => v.toFixed(3) },
  { key: 'return_mae', label: 'Return MAE', hint: 'expected-return error', fmt: (v) => v.toFixed(3) },
  { key: 'n_train', label: 'Train rows', hint: '', fmt: (v) => num(v, 0) },
  { key: 'n_test', label: 'Test rows', hint: '', fmt: (v) => num(v, 0) },
]

export default function ModelPage() {
  const model = useModel()
  const features = useModelFeatures()
  const m = model.data

  if (model.isPending) return <StateMessage kind="loading" />
  if (model.isError) return <StateMessage kind="error">{model.error.message}</StateMessage>

  const importance = Object.entries(
    Object.keys(m!.top_features).length ? m!.top_features : (features.data?.importance ?? {}),
  ).sort((a, b) => b[1] - a[1])
  const maxImp = Math.max(...importance.map(([, v]) => v), 1e-9)
  const featureNames = features.data?.metadata.features ?? []

  return (
    <div className="space-y-4">
      <Panel bodyClassName="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold">{m!.name}</h2>
          <Tag tone={m!.is_fitted ? 'profit' : 'loss'}>{m!.is_fitted ? 'Fitted' : 'Not fitted'}</Tag>
          {m!.synthetic && <Tag tone="warn">Synthetic data</Tag>}
          <span className="ml-auto text-xs text-muted-foreground">
            Trained {m!.trained_at ? dateTimeIST(m!.trained_at) : '—'} · {num(m!.n_samples, 0)} samples
          </span>
        </div>
        <p className="text-sm text-muted-foreground">
          Predicts: <span className="text-foreground">{m!.label_definition || '—'}</span>
        </p>
        {m!.synthetic && (
          <div className="flex gap-2 rounded-md border border-warn/40 bg-warn/10 p-3 text-xs text-warn">
            <AlertTriangle className="size-4 shrink-0" />
            This model was trained on synthetic data, so its scores only prove the pipeline works.
            Retrain on captured snapshots once the snapshot job has collected a few sessions.
          </div>
        )}
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          {METRICS.map(({ key, label, hint, fmt }) => {
            const v = (m!.metrics as Record<string, number>)[key]
            return <Stat key={key} label={label} value={v == null ? '—' : fmt(v)} sub={hint} />
          })}
        </div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel title={importance.length ? 'Feature importance' : `Features · ${featureNames.length}`}>
          {importance.length > 0 ? (
            <ul className="space-y-2">
              {importance.map(([k, v]) => (
                <li key={k} className="grid grid-cols-[180px_1fr_60px] items-center gap-3 text-xs">
                  <span className="truncate">{k}</span>
                  <Meter value={v / maxImp} />
                  <span className="num text-right">{v.toFixed(3)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <>
              <p className="mb-3 text-xs text-muted-foreground">
                This model does not report feature importance. These are the inputs it scores on.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {featureNames.map((f) => (
                  <span key={f} className="rounded border bg-panel px-2 py-0.5 font-mono text-[11px]">
                    {f}
                  </span>
                ))}
              </div>
            </>
          )}
        </Panel>
        <TrainPanel />
      </div>
    </div>
  )
}

function TrainPanel() {
  const train = useTrain()
  const health = useHealth()
  const [data, setData] = useState<'captured' | 'synthetic'>('captured')
  const [name, setName] = useState('default')
  const [underlying, setUnderlying] = useState('ALL')
  const [target, setTarget] = useState('0.5')
  const [stop, setStop] = useState('2.0')
  const [rows, setRows] = useState('4000')

  const run = () =>
    train.mutate(
      {
        name,
        synthetic: data === 'synthetic',
        rows: Number(rows),
        underlying: underlying === 'ALL' ? null : underlying,
        target_pct: Number(target),
        stop_multiple: Number(stop),
      },
      {
        onSuccess: (r) =>
          toast.success(
            `Trained "${r.name}"` +
              (r.metrics.roc_auc != null ? ` · AUC ${r.metrics.roc_auc.toFixed(3)}` : ''),
          ),
        onError: (e) => toast.error(e.message, { duration: 10000 }),
      },
    )

  return (
    <Panel title="Train" className="self-start" bodyClassName="space-y-4">
      <Segmented
        value={data}
        onChange={setData}
        options={[
          { value: 'captured', label: 'Captured snapshots' },
          { value: 'synthetic', label: 'Synthetic' },
        ]}
      />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Model name" id="m-name">
          <Input id="m-name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        {data === 'synthetic' ? (
          <Field label="Rows" id="m-rows">
            <Input id="m-rows" type="number" value={rows} onChange={(e) => setRows(e.target.value)} />
          </Field>
        ) : (
          <Field label="Underlying" id="m-und">
            <select
              id="m-und"
              value={underlying}
              onChange={(e) => setUnderlying(e.target.value)}
              className="h-9 w-full rounded-md border bg-transparent px-2 text-sm"
            >
              <option value="ALL">All</option>
              {(health.data?.universe ?? []).map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Target (× credit)" id="m-target">
          <Input id="m-target" type="number" step="0.1" value={target} onChange={(e) => setTarget(e.target.value)} />
        </Field>
        <Field label="Stop (× credit)" id="m-stop">
          <Input id="m-stop" type="number" step="0.1" value={stop} onChange={(e) => setStop(e.target.value)} />
        </Field>
      </div>
      <p className="text-xs text-muted-foreground">
        Label: did the structure reach {Number(target) * 100}% of its credit as profit before losing{' '}
        {stop}× the credit? Training replaces the model named "{name}".
      </p>
      <Button onClick={run} disabled={train.isPending} className="w-full">
        <Play />
        {train.isPending ? 'Training…' : 'Train model'}
      </Button>
    </Panel>
  )
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  )
}
