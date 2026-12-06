const p = new URLSearchParams(location.search);
const labels = { adult: 'the adult content list', custom: 'your custom block list' };
const cat = labels[p.get('c')] || 'your protection settings';
document.getElementById('why').textContent = `This page matched ${cat}. SafeGuard does not store which sites you visit.`;
document.getElementById('back').onclick = () => history.length > 1 ? history.back() : window.close();
document.getElementById('dash').onclick = () => chrome.runtime.openOptionsPage?.();
