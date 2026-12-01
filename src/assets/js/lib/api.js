/** 只读公开接口。所有请求都可被 AbortController 取消（切到后台时丢掉在途请求）。 */

async function get(path, { signal } = {}) {
  const res = await fetch(`/api${path}`, {
    signal,
    headers: { accept: "application/json" },
    credentials: "same-origin",
  });
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  nodes: (signal) => get("/nodes", { signal }).then((d) => d.nodes ?? []),
  me: (signal) => get("/me", { signal }).catch(() => null),
  config: (short, signal) => get(`/themes/${short}/config`, { signal }).catch(() => null),
  metrics: (id, hours, points, signal) =>
    get(`/nodes/${id}/metrics?hours=${hours}&points=${points}&series=metrics`, { signal }).then((d) => d.metrics ?? []),
  ping: (id, hours, points, signal) =>
    get(`/nodes/${id}/metrics?hours=${hours}&points=${points}&series=ping`, { signal }).catch(() => null),
};
