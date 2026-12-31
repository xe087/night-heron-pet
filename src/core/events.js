// 极简事件总线
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.NH = root.NH || {}; root.NH.EventBus = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function EventBus() { this._h = new Map(); }
  EventBus.prototype.on = function (type, fn) {
    if (!this._h.has(type)) this._h.set(type, new Set());
    this._h.get(type).add(fn);
    return () => this.off(type, fn);
  };
  EventBus.prototype.off = function (type, fn) { const s = this._h.get(type); if (s) s.delete(fn); };
  EventBus.prototype.emit = function (type, payload) {
    const s = this._h.get(type);
    if (s) for (const fn of [...s]) { try { fn(payload); } catch (e) { console.error('[EventBus]', e); } }
  };
  return EventBus;
});
