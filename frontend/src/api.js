// One helper for every backend call: adds the token and turns errors into exceptions.
export async function api(path, body) {
  const token = sessionStorage.getItem('token');
  const res = await fetch(`/api${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message ?? 'The server did not respond. Try again.'), { status: res.status });
  return data;
}
