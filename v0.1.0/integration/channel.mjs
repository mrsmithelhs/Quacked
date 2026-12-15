export const BRIDGE_CHANNEL = 'acr-daily-bridge';

function makeBridgeMessageId(prefix = 'msg') {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function resolveInitialTargets(allowedOrigins, targetOrigin, windowObj) {
  if (typeof targetOrigin === 'string' && allowedOrigins.includes(targetOrigin)) {
    return [targetOrigin];
  }
  try {
    const ref = windowObj?.document?.referrer;
    if (ref) {
      const refOrigin = new URL(ref).origin;
      if (allowedOrigins.includes(refOrigin)) {
        return [refOrigin];
      }
    }
  } catch {
    // Ignore invalid referrer
  }
  return [...allowedOrigins];
}

export function createParentChannel({
  allowedOrigins = [],
  targetOrigin = null,
  parentWindow = typeof window !== 'undefined' ? window.parent : null,
  windowObj = typeof window !== 'undefined' ? window : null,
  timeoutMs = 25000,
} = {}) {
  if (!Array.isArray(allowedOrigins) || allowedOrigins.length === 0) {
    throw new TypeError('createParentChannel requires a non-empty allowedOrigins list');
  }
  if (!windowObj || typeof windowObj.addEventListener !== 'function') {
    throw new TypeError('createParentChannel requires a window object');
  }
  if (!parentWindow || parentWindow === windowObj || typeof parentWindow.postMessage !== 'function') {
    throw new Error('Parent frame is unavailable for postMessage bridge');
  }

  const allowedSet = new Set(allowedOrigins);
  const pending = new Map();
  let boundOrigin = null;
  let listenerAttached = false;
  let destroyed = false;
  let openPromise = null;

  function onMessage(event) {
    if (destroyed) return;
    if (event.source !== parentWindow) return;
    if (!allowedSet.has(event.origin)) return;
    if (boundOrigin !== null && event.origin !== boundOrigin) return;

    const msg = event.data;
    if (!msg || typeof msg !== 'object' || msg.channel !== BRIDGE_CHANNEL) return;

    if (msg.type === 'ready' && msg.id && pending.has(msg.id)) {
      const entry = pending.get(msg.id);
      if (entry.kind !== 'open') return;
      boundOrigin = event.origin;
      clearTimeout(entry.timer);
      pending.delete(msg.id);
      entry.resolve({ origin: boundOrigin });
      return;
    }

    if (msg.type === 'rpc-result' && msg.id && pending.has(msg.id)) {
      const entry = pending.get(msg.id);
      if (entry.kind !== 'rpc') return;
      clearTimeout(entry.timer);
      pending.delete(msg.id);
      if (msg.ok === true) {
        entry.resolve(msg.result);
      } else {
        const err = new Error(typeof msg.error === 'string' && msg.error ? msg.error : 'RPC failed');
        err.code = 'BRIDGE_RPC_ERROR';
        entry.reject(err);
      }
    }
  }

  function attachListener() {
    if (listenerAttached || destroyed) return;
    windowObj.addEventListener('message', onMessage);
    listenerAttached = true;
  }

  function detachListener() {
    if (!listenerAttached) return;
    windowObj.removeEventListener('message', onMessage);
    listenerAttached = false;
  }

  function open() {
    if (destroyed) {
      return Promise.reject(new Error('Bridge channel has been destroyed'));
    }
    if (boundOrigin !== null) {
      return Promise.resolve({ origin: boundOrigin });
    }
    if (openPromise) return openPromise;

    attachListener();
    const openId = makeBridgeMessageId('open');
    const targets = resolveInitialTargets(allowedOrigins, targetOrigin, windowObj);

    openPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(openId);
        openPromise = null;
        reject(new Error('Timed out waiting for parent bridge ready handshake'));
      }, timeoutMs);

      pending.set(openId, {
        kind: 'open',
        timer,
        resolve,
        reject,
      });

      for (const origin of targets) {
        parentWindow.postMessage(
          {
            channel: BRIDGE_CHANNEL,
            type: 'open',
            id: openId,
          },
          origin,
        );
      }
    });

    return openPromise;
  }

  function call(method, payload = {}) {
    if (destroyed) {
      return Promise.reject(new Error('Bridge channel has been destroyed'));
    }
    if (boundOrigin === null) {
      return Promise.reject(new Error('Bridge channel is not open'));
    }

    const reqId = makeBridgeMessageId('rpc');
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(reqId);
        reject(new Error(`Bridge RPC "${method}" timed out`));
      }, timeoutMs);

      pending.set(reqId, {
        kind: 'rpc',
        timer,
        resolve,
        reject,
      });

      parentWindow.postMessage(
        {
          channel: BRIDGE_CHANNEL,
          type: 'rpc',
          id: reqId,
          method,
          payload,
        },
        boundOrigin,
      );
    });
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    detachListener();
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('Bridge channel destroyed'));
    }
    pending.clear();
    boundOrigin = null;
    openPromise = null;
  }

  return {
    open,
    call,
    destroy,
    getBoundOrigin: () => boundOrigin,
    isOpen: () => !destroyed && boundOrigin !== null,
  };
}
