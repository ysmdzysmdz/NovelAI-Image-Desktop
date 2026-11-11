// Exercise the standalone page in Chromium, without a server or network.
const fs = require('node:fs');
const path = require('node:path');
if (!process.versions.electron) {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename], { env, stdio: 'inherit' });
  process.exitCode = result.status ?? 1;
} else {
  const { app, BrowserWindow } = require('electron');
  app.whenReady().then(async () => {
    const win = new BrowserWindow({ show: false, width: 390, height: 844, webPreferences: { sandbox: true, offscreen: true } });
    const timeout = setTimeout(() => app.exit(1), 30000);
    try {
      const base = { stylePrompt: 'style', prompt: '', negativePrompt: '', charCaptions: [], references: [], rows: [], group: 'Default', rating: 0, aestheticRating: 0, sunRating: 0 };
      const data = [
        ...Array.from({ length: 35 }, (_, i) => ({
          ...base, kind: 'style', name: 'Style ' + i, group: i === 0 ? 'Special' : 'Default', rating: i === 0 ? 3 : 0,
          references: i === 0 ? [{ name: 'reference', path: 'preset/image.png' }] : [],
          rows: i === 0 ? [{ name: 'Artwork', images: [{ name: 'artwork', path: 'artwork.png' }] }] : [],
        })),
        { ...base, kind: 'prompt', name: 'Prompt', charCaptions: [{ prompt: 'unique character', useCoords: true, x: .3, y: .7 }] },
      ];
      const html = fs.readFileSync(path.join(__dirname, '../src/features/presets/preset-offline.html'), 'utf8').replace('/*PRESET_DATA*/[]', JSON.stringify(data));
      await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
      console.log(await win.webContents.executeJavaScript(`(async () => {
        const check=(value,message)=>{if(!value)throw new Error(message);};
        check(document.querySelectorAll('.card').length===30,'Pagination');
        const artwork = document.querySelector('.card details:last-child');
        check(artwork?.open && artwork.querySelector('figcaption')?.textContent === 'artwork', 'Artwork section should be open by default');
        artwork.querySelector('summary').click();
        check(!artwork.open, 'Artwork section should still collapse');
        $('more').click();check(document.querySelectorAll('.card').length===35,'Load more');
        $('group').value='Special';$('group').dispatchEvent(new Event('change',{bubbles:true}));
        check(document.querySelectorAll('.card').length===1,'Group filter');
        $('reset').click();$('rating').value='3';$('rating').dispatchEvent(new Event('change',{bubbles:true}));
        check(document.querySelectorAll('.card').length===1,'Rating filter');
        $('rating-comparison').value='≤';$('rating').value='0';$('rating').dispatchEvent(new Event('change',{bubbles:true}));
        check($('count').textContent.includes('34 / 35'),'Rating comparison');
        document.querySelector('[data-kind="prompt"]').click();$('search').value='UNIQUE CHARACTER';$('search').dispatchEvent(new Event('input'));
        check(document.querySelectorAll('.card').length===1,'Character search');
        check($('results').textContent.includes('(0.3, 0.7)'),'Character coordinates');
        $('search').value='missing';$('search').dispatchEvent(new Event('input'));check(document.querySelectorAll('.card').length===0,'Empty results');
        document.querySelector('[data-kind="style"]').click();$('reset').click();
        const file=new File(['test'],'image.png',{type:'image/png'});Object.defineProperty(file,'webkitRelativePath',{value:'refs/preset/image.png'});
        const transfer=new DataTransfer();transfer.items.add(file);$('reference-files').files=transfer.files;$('reference-files').dispatchEvent(new Event('change'));
        check($('results').querySelector('img').src.startsWith('blob:'),'Local image matching');
        check(sources.gallery.count===0&&sources.reference.count===1,'Independent directories');
        const one=new File(['a'],'duplicate.png'),two=new File(['b'],'duplicate.png');
        Object.defineProperty(one,'webkitRelativePath',{value:'refs/a/duplicate.png'});Object.defineProperty(two,'webkitRelativePath',{value:'refs/b/duplicate.png'});
        const duplicates=new DataTransfer();duplicates.items.add(one);duplicates.items.add(two);$('reference-files').files=duplicates.files;$('reference-files').dispatchEvent(new Event('change'));
        check(resolveImage(sources.reference,'unknown/duplicate.png')===null,'Ambiguous names must not match');
        check(resolveImage(sources.reference,'a/duplicate.png')!==null,'Relative path disambiguation');
        check(document.documentElement.scrollWidth<=innerWidth,'Mobile horizontal overflow');
        return 'PASS: offline pagination, search, group/rating filters, characters, local folder matching and mobile width';
      })()`));
      clearTimeout(timeout);win.destroy();app.exit(0);
    } catch (error) { console.error(error);clearTimeout(timeout);win.destroy();app.exit(1); }
  });
}
