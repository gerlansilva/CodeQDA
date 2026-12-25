'use strict';
/* Projetos vindos de fora (arquivo importado ou nuvem) passam por aqui antes de ir para a tela:
   identificadores, cores, imagens e números entram no HTML e precisam ter o formato que o programa gera. */
const SAFE_ID = /^[A-Za-z0-9_.:-]{1,80}$/;
const SAFE_COLOR = /^#[0-9a-fA-F]{3,8}$/;
const SAFE_IMG = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const NUMERIC = ['num', 'n', 'p', 'o', 'rev', 'updated', 'created', 'backupRev', 'lastBackup', 'x', 'y', 'w', 'h'];
function clean(project) {
  const walk = v => {
    if (!v || typeof v !== 'object') return;
    for (const k of Object.keys(v)) {
      const x = v[k];
      if (k === 'id' && !(typeof x === 'string' && SAFE_ID.test(x))) throw new Error('identificador inválido no projeto');
      if (k === 'color' && x != null && !(typeof x === 'string' && SAFE_COLOR.test(x))) v[k] = '#5b6b82';
      else if (k === 'img' && x != null && !(typeof x === 'string' && SAFE_IMG.test(x))) v[k] = '';
      else if (NUMERIC.includes(k) && x != null && typeof x !== 'object' && typeof x !== 'number') v[k] = Number(x) || 0;
      else walk(x);
    }
  };
  walk(project);
  return project;
}
