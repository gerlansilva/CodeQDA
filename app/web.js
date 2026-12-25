'use strict';
/* Só para a versão online: primeira visita, retorno ao último documento e celular.
   No programa de computador (Tauri) este arquivo não faz nada. */
(() => {
  if (window.__TAURI__ || window.__TAURI_INTERNALS__) return;
  document.documentElement.classList.add('web');

  const POS = 'codeqda.pos';
  const read = () => { try { return JSON.parse(localStorage.getItem(POS)) || null; } catch (e) { return null; } };
  const save = () => {
    if (!window.__ready || !P || !S.doc || !P.docs.some(d => d.id === S.doc)) return;
    const v = $('#viewer'), old = read();
    // fora da tela do documento o leitor não tem altura: fica a posição anterior
    const at = v.clientHeight && v.scrollHeight ? v.scrollTop / v.scrollHeight : old?.doc === S.doc ? old.at : 0;
    try { localStorage.setItem(POS, JSON.stringify({ p: P.id, doc: S.doc, at })); } catch (e) {}
  };

  let first = true;
  const _home = showHome;
  showHome = async function () {
    // na abertura, quem já tem projeto volta direto para onde parou
    if (first) {
      first = false;
      if ((await allProjects()).length) return restore();
    }
    await _home();
    const home = $('#home'), empty = !home.querySelector('ul li');
    home.classList.toggle('empty', empty);
    if (!empty) return;
    const box = document.createElement('div'); box.className = 'start';
    const add = (ic, label, fn) => {
      const b = document.createElement('button'); b.type = 'button'; b.innerHTML = ic + '<span>' + label + '</span>'; b.onclick = fn; box.append(b);
    };
    add(icon('plus'), 'Novo projeto', createProject);
    add(icon('open'), 'Abrir arquivo', () => $('#fileProj').click());
    const cloud = home.querySelector('header .cloud');
    if (cloud) add(cloud.querySelector('svg').outerHTML, 'GitHub', () => cloud.click());
    home.querySelector('.body').append(box);
  };

  async function restore() {
    const pos = read();
    // start() já abriu o último projeto; aqui só o documento e o ponto da leitura
    if (!pos || pos.p !== P.id || !P.docs.some(d => d.id === pos.doc)) return;
    S.doc = pos.doc; S.rendered = null;
    await refresh();
    const v = $('#viewer'), until = Date.now() + 4000;
    const scroll = () => {
      if (v.querySelector('.page')) return requestAnimationFrame(() => { v.scrollTop = pos.at * v.scrollHeight; });
      if (Date.now() < until) setTimeout(scroll, 100);
    };
    scroll();
  }

  let timer;
  const later = () => { clearTimeout(timer); timer = setTimeout(save, 300); };
  $('#viewer').addEventListener('scroll', later, { passive: true });
  addEventListener('click', later, true);
  addEventListener('pagehide', save);

  /* ---------- celular ---------- */
  const phone = matchMedia('(max-width:700px)'), body = document.body.classList;
  $('#rail').addEventListener('click', e => {
    const t = e.target.closest('button')?.dataset.t;
    if (!phone.matches || !t) return;
    body.toggle('m-search', t === 'find');
    body.toggle('m-list', t === 'doc' && S.mode === 'doc' && !body.contains('m-list'));
  }, true);
  $('#palette').addEventListener('click', e => { if (e.target.closest('.row')) body.remove('m-list'); });
  $('#stage').addEventListener('pointerdown', () => body.remove('m-list'));
  $('#search').addEventListener('blur', e => { if (!e.target.value) body.remove('m-search'); });
})();
