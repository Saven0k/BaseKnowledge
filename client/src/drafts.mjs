/** Recover only a structurally valid local draft; never throw for damaged storage. */
export function parseDraft(raw) {
  if (!raw) return null;
  try {
    const draft = JSON.parse(raw);
    if (!draft || typeof draft.title !== 'string' || typeof draft.content !== 'string' || typeof draft.category !== 'string' || !['all', 'student', 'teacher', 'city', 'form'].includes(draft.role) || !['draft', 'review', 'published'].includes(draft.status) || !Array.isArray(draft.role_context) || !draft.role_context.every((value) => typeof value === 'string') || !Number.isInteger(draft.version)) return null;
    return draft;
  } catch { return null; }
}
