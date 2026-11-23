const verifiedContexts = new WeakSet();

export function registerVerifiedAutomationContext(value) {
  if (value === null || typeof value !== 'object') throw new TypeError('Automation context must be an object.');
  verifiedContexts.add(value);
  return value;
}

export function isVerifiedAutomationContext(value) {
  return value !== null && typeof value === 'object' && verifiedContexts.has(value);
}
