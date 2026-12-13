// Best-effort rate limiting: uses the platform binding when the deployment provides one.
export async function isLimited(env, binding, key) {
  const limiter = env[binding];
  if (!limiter?.limit) return false;
  try {
    const { success } = await limiter.limit({ key });
    return !success;
  } catch {
    return false;
  }
}
