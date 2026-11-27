const escape = (value) => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');

const picture = (map, file) => './media/' + map.id + '/' + file;
const number = (index) => String(index + 1).padStart(2, '0');
const chapterID = (map) => 'map-' + map.id;

function sourceRepository() {
  const slug = process.env.GITHUB_REPOSITORY ?? '';
  if (!/^[\w.-]+\/[\w.-]+$/.test(slug)) return null;
  const ref = /^[a-f\d]{40}$/i.test(process.env.GITHUB_SHA ?? '') ? process.env.GITHUB_SHA : 'main';
  const url = 'https://github.com/' + slug;
  return { url, tree: url + '/tree/' + ref };
}

function chapter(map, index, total, repo) {
  const opening = map.views[0];
  const key = chapterID(map);
  const position = total > 1
    ? `<p class="position" aria-label="第 ${index + 1} 张地图，共 ${total} 张">${number(index)} / ${String(total).padStart(2, '0')}</p>`
    : '';
  const files = map.views.map((view, i) => `
            <button type="button" data-frame="${picture(map, view.file)}"
              data-description="${escape(view.alt)}" aria-pressed="${i === 0}">
              <img src="${picture(map, view.file)}" alt="" loading="lazy" decoding="async" width="160" height="90">
              <span>${escape(view.label)}</span>
            </button>`).join('');
  return `
      <section class="stage chapter" id="${key}" aria-labelledby="title-${key}" tabindex="-1">
        <img class="landscape chapter-image" src="${picture(map, opening.file)}" alt="${escape(opening.alt)}" loading="lazy" decoding="async">
        <div class="stage-wrap chapter-wrap">
          <div class="chapter-copy">
            ${position}
            <h2 id="title-${key}">${escape(map.name)}</h2>
            <p class="english-title" lang="en">${escape(map.title)}</p>
            <p class="chapter-summary">${escape(map.summary)}</p>
            <div class="actions">
              <a class="play" href="./play/${map.id}/" target="_blank" rel="noopener"
                aria-label="试玩 ${escape(map.title)}，在新标签页打开">进入试玩 <span aria-hidden="true">↗</span></a>
              ${repo ? '<a class="source-link" href="' + repo.tree + '/maps/' + map.id + '" target="_blank" rel="noopener">查看源码 ↗</a>' : ''}
            </div>
            <div class="scene-picker" role="group" aria-label="切换地图画面">${files}
            </div>
          </div>
        </div>
      </section>`;
}

export function renderGallery(template, projects) {
  const repo = sourceRepository();
  const featured = projects[0];
  const directory = projects.map((map, index) => `
              <li><a href="#${chapterID(map)}">
                <span class="directory-no">${number(index)}</span>
                <span class="directory-title">${escape(map.name)}</span>
                <span class="directory-arrow" aria-hidden="true">↓</span>
              </a></li>`).join('');
  return template
    .replaceAll('#first-map', '#' + chapterID(featured))
    .replace('{{hero-cover}}', picture(featured, featured.cover))
    .replace('<!-- repository -->', repo ? '<a href="' + repo.url + '" target="_blank" rel="noopener">GitHub ↗</a>' : '')
    .replace('<!-- directory -->', () => directory)
    .replace('<!-- chapters -->', () => projects.map((map, index) => chapter(map, index, projects.length, repo)).join('\n'));
}
