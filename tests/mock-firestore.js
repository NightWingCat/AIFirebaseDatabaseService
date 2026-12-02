// 테스트용 가짜 Firestore — 쓰기는 window.__writes 에 기록
window.__writes = [];
const snapOf = () => ({ exists: () => false, data: () => null, docs: [], size: 0 });
export const collection = (...p) => ({ path: p.slice(1).join('/') });
export const doc = (...p) => ({ path: p.slice(1).join('/') });
export const query = (r) => r;
export const orderBy = () => null;
export const limit = () => null;
export const serverTimestamp = () => ({ __ts: true });
export const getDocs = async () => snapOf();
export const getDoc = async () => snapOf();
export const onSnapshot = (ref, cb) => { setTimeout(() => cb(snapOf()), 0); return () => {}; };
export const setDoc = async (ref, data) => { window.__writes.push({ op: 'set', path: ref.path, data }); };
export const addDoc = async (ref, data) => { window.__writes.push({ op: 'add', path: ref.path, data }); };
