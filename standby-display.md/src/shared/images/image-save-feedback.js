"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.settleImageSave = settleImageSave;
exports.createImageSaveTracker = createImageSaveTracker;
// Only inspect structured results, never parse remote error text or claim a
// save completed before IPC resolves (including the actual filesystem write).
function settleImageSave(notice, result) {
    if (result.cancelled)
        return { ...notice, state: "cancelled" };
    const saved = result.savedPaths?.length ?? result.count ?? (result.filePath ? 1 : undefined);
    const failed = result.failed ?? 0;
    const hasOutput = (saved ?? 0) > 0 || (result.ok && Boolean(result.path));
    const state = hasOutput && failed > 0 ? "partial"
        : result.ok && (result.savedPaths === undefined || saved > 0) ? "success" : "error";
    return { ...notice, state, saved, failed,
        path: hasOutput ? result.outputDir || result.filePath || result.path || result.savedPaths?.[0] : undefined };
}
function createImageSaveTracker() {
    let sequence = 0;
    let notices = [];
    const listeners = new Set();
    const pending = new Map();
    const emit = () => {
        for (const listener of listeners) {
            try {
                listener(notices.map(item => ({ ...item })));
            }
            catch { /* A closed view must not fail a save. */ }
        }
    };
    return {
        subscribe(listener) {
            listeners.add(listener);
            listener(notices.map(item => ({ ...item })));
            return () => { listeners.delete(listener); };
        },
        dismiss(id) { notices = notices.filter(item => item.id !== id || item.state === "pending"); emit(); },
        run(key, kind, operation, total) {
            const active = pending.get(key);
            if (active)
                return active;
            const notice = { id: ++sequence, kind, state: "pending", total };
            // Keep active tasks and a bounded number of recent finished notices.
            const recent = notices.filter(item => item.state !== "pending").slice(-19);
            notices = [...notices.filter(item => item.state === "pending"), ...recent, notice];
            const finish = (value) => { notices = notices.map(item => item.id === notice.id ? value : item); emit(); };
            const promise = Promise.resolve().then(operation).then(result => {
                finish(settleImageSave(notice, result));
                return result;
            }, error => {
                const code = String(error?.code ?? "");
                finish({ ...notice, state: "error", errorCode: ["ENOSPC", "EACCES", "EPERM", "ENOENT"].includes(code) ? code : undefined });
                throw error;
            }).finally(() => { pending.delete(key); });
            pending.set(key, promise);
            emit();
            return promise;
        },
    };
}
//# sourceMappingURL=image-save-feedback.js.map