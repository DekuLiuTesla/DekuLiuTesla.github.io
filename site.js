// Project a field of points behind the portrait.
const canvas = document.querySelector('canvas');
canvas.width = 1080;
canvas.height = 800;
const ctx = canvas.getContext('2d');
for (let i = 0; i < 90; i++) {
  for (let j = 0; j < 42; j++) {
    const x = i / 89, z = j / 41;
    const y = 0.32 + z * 0.49 + 0.16 * Math.sin(8 * x + 3 * z)
      - 0.25 * Math.exp(-100 * (x - 0.8 + z * 0.15) ** 2);
    ctx.fillStyle = 'rgba(41, 92, 196,' + (Math.sin(Math.PI * x) ** 1.25 * (0.8 - 0.5*z)) + ')';
    ctx.beginPath();
    ctx.arc(x * 1080, y * 800, 2.4 + z, 0, 2 * Math.PI);
    ctx.fill();
  }
}

const filters = document.querySelector('.filters');
const papers = document.querySelectorAll('.paper');
function selectTopic(topic) {
  for (const button of filters.children) {
    button.setAttribute('aria-pressed', button.dataset.topic === topic);
  }
  for (const paper of papers) {
    paper.hidden = topic !== 'all' && paper.dataset.topic !== topic;
  }
}
filters.hidden = false;
filters.addEventListener('click', event => {
  if (event.target.matches('button')) selectTopic(event.target.dataset.topic);
});
document.addEventListener('click', event => {
  if (event.target.closest('a[href$="-paper"]')) selectTopic('all');
});

const clips = document.querySelectorAll('video');
const visibility = new IntersectionObserver(entries => {
  for (const entry of entries) if (!entry.isIntersecting) entry.target.pause();
});
for (const video of clips) {
  const wrapper = document.createElement('div');
  wrapper.className = 'player';
  const play = document.createElement('button');
  play.className = 'play';
  play.setAttribute('aria-label', 'Play ' + video.getAttribute('aria-label'));
  const duration = document.createElement('small');
  duration.textContent = video.dataset.duration;
  play.append(duration);
  video.before(wrapper);
  wrapper.append(video, play);
  video.controls = false;
  play.onclick = () => {
    video.controls = true;
    play.hidden = true;
    video.focus();
    video.play().catch(() => { video.controls = true; });
  };
  video.onplay = () => {
    for (const other of clips) if (video !== other) other.pause();
  };
  video.onended = () => {
    video.controls = false;
    play.hidden = false;
  };
  visibility.observe(video);
}

// The scheduled snapshot is independent of GitHub Pages rebuilds.
function displayMetric(id, { value, date }) {
  const metric = document.getElementById(id);
  const time = metric.querySelector('time');
  if (!Number.isSafeInteger(value) || value < 0 || date < time.dateTime) return;
  const label = new Date(date).toLocaleDateString('en-GB', {
    day:'numeric', month:'short', year:'numeric', timeZone:'UTC'
  });
  metric.querySelector('strong').textContent = value.toLocaleString('en-US');
  time.dateTime = date;
  time.textContent = label;
}

async function loadJSON(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('Metrics unavailable');
  return response.json();
}

async function refreshMetrics() {
  const liveSite = location.hostname === 'dekuliutesla.github.io';
  const source = liveSite
    ? 'https://raw.githubusercontent.com/DekuLiuTesla/DekuLiuTesla.github.io/HEAD/metrics.json'
    : 'metrics.json';
  let repos;
  try {
    const data = await loadJSON(source);
    displayMetric('citations', data.citations);
    // Older snapshots counted all publication links. Only use snapshots with pins.
    repos = data.stars.repos;
    if (!Array.isArray(repos) || !repos.every(name => /^[\w.-]+\/[\w.-]+$/.test(name))) return;
    displayMetric('stars', data.stars);
  } catch { return; }
  if (!liveSite || !repos.length) return;

  const key = 'pinned-stars:' + repos.join(',');
  try {
    const cached = JSON.parse(localStorage.getItem(key));
    if (cached && Date.now() - cached.timestamp < 3600000) {
      displayMetric('stars', cached);
      return;
    }
  } catch { /* Storage may be disabled. */ }
  try {
    const results = await Promise.all([...repos].map(path =>
      loadJSON('https://api.github.com/repos/' + path)));
    const counts = new Map(results.map(repo => [repo.id, repo.stargazers_count]));
    const value = [...counts.values()].reduce((sum, n) => sum + n, 0);
    const snapshot = { value, date: new Date().toISOString().slice(0, 10), timestamp: Date.now() };
    displayMetric('stars', snapshot);
    localStorage.setItem(key, JSON.stringify(snapshot));
  } catch { /* Never substitute a partial sum for the last complete count. */ }
}
if (location.protocol !== 'file:') refreshMetrics();

// Keep the publication list lightweight. Load one full-size asset on demand.
const viewer = document.querySelector('#viewer');
const stage = viewer.querySelector('.viewer-body');
for (const link of document.querySelectorAll('.paper a[data-name]')) {
  if (!viewer.showModal) break;
  link.setAttribute('aria-haspopup', 'dialog');
  link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    for (const clip of clips) clip.pause();
    const caption = link.dataset.caption || link.querySelector('img').alt;
    viewer.querySelector('h3').textContent = link.dataset.name;
    viewer.querySelector('p').textContent = caption;
    viewer.querySelector('a').href = link.href;
    const isVideo = link.pathname.endsWith('.mp4');
    const asset = document.createElement(isVideo ? 'video' : 'img');
    if (isVideo) {
      asset.controls = true;
      asset.playsInline = true;
      asset.muted = true;
      asset.setAttribute('aria-label', caption);
    } else {
      asset.alt = caption;
    }
    asset.src = link.href;
    stage.replaceChildren(asset);
    viewer.showModal();
    if (isVideo) asset.play().catch(() => asset.focus());
  });
}
viewer.addEventListener('close', () => {
  const video = stage.querySelector('video');
  if (video) {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
  stage.replaceChildren();
});
viewer.addEventListener('click', event => {
  if (event.target === viewer) viewer.close();
});
