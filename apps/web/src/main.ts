import { toHealthView, type ServiceState } from './health.js';

const label: Record<ServiceState, string> = { ok: 'Up', down: 'Down' };

function show(id: string, state: ServiceState): void {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = label[state];
  el.dataset.state = state;
}

async function checkHealth(): Promise<void> {
  let view;
  try {
    const res = await fetch('/api/health');
    const body: unknown = await res.json().catch(() => undefined);
    view = toHealthView(res.status, body);
  } catch {
    view = toHealthView(null, undefined);
  }
  show('api-status', view.api);
  show('clickhouse-status', view.clickhouse);
}

void checkHealth();
