// 테스트용 가짜 auth.js
export const db = {};
export const ready = Promise.resolve({ email: 'admin@test.local', displayName: 'Admin' });
export const checkAdmin = async () => true;
export const renderWho = (el, u) => { if (el) el.textContent = u.email; };
export const logout = () => {};
export const auth = {};
