'use strict';

window.AfterglowFileBrowser = {
  definition:{title:'File Browser', icon:'▰', caption:'Browse local folders and open live file previews', width:465, height:460, category:'System'},
  render(content, widget, {node,button,api}) {
    let root;
    let path=[];
    let selected;
    let generation=0;
    let busy=false;
    let signature;
    let version;
    let showing=false;
    let rootRequest=0;
    const panel=node('div','file-browser');
    const tools=node('div','feed-toolbar');
    const choose=button('Choose folder');
    const up=button('Up');
    const refresh=button('Refresh');
    tools.append(choose,up,refresh);
    const crumb=node('div','widget-caption');
    const status=node('div','widget-caption');
    status.setAttribute('role','status');
    const files=node('select');
    files.size=7;
    files.setAttribute('aria-label','Files and folders');
    const actions=node('div','feed-toolbar');
    const inside=button('Open in widget');
    const outside=button('Open externally');
    const close=button('Close preview');
    actions.append(inside,outside,close);
    const preview=node('div','file-browser-preview');
    panel.append(tools,crumb,status,files,actions,preview);
    content.append(panel);
    const readableError=(error)=>String(error?.message||'Unable to read the folder.').replace(/^Error invoking remote method .*?: (?:Error: )?/,'');
    function controls() {
      crumb.textContent=root ? [root.name,...path].join(' / ') : 'Choose a folder to begin.';
      files.hidden=!root;
      up.disabled=!path.length;
      refresh.disabled=!root;
      inside.disabled=!selected;
      outside.disabled=!selected||selected.directory;
      inside.textContent=selected?.directory?'Open folder':'Open in widget';
      close.hidden=!showing;
    }
    function resetPreview() {
      showing=false;version=undefined;preview.replaceChildren();
    }
    function selectEntry(row) {
      selected=row;resetPreview();controls();
    }
    function newFolder(parts) {
      path=parts;generation++;signature=undefined;busy=false;
      selectEntry(undefined);
      files.replaceChildren();status.textContent='';
      void load();
    }
    async function load() {
      if(!root||busy)return;
      const current=++generation;
      const folder=[...path];
      busy=true;
      try {
        const rows=await api.listLocalFiles(root.key,folder);
        if(current!==generation)return;
        const next=JSON.stringify(rows);
        if(next!==signature){
          signature=next;
          const prior=rows.find(row=>row.name===selected?.name&&row.directory===selected.directory);
          if(!prior)selectEntry(undefined);
          files.replaceChildren(...rows.map(row=>{
            const option=node('option','',(row.directory?'▸ ':'')+row.name);
            option.value=row.name;
            option.dataset.directory=String(row.directory);
            return option;
          }));
          files.value=selected?.name||'';
        }
        status.textContent=rows.length?'':'Folder is empty.';
      } catch(error) {
        if(current!==generation)return;
        signature=undefined;
        files.replaceChildren();
        selectEntry(undefined);
        status.textContent=readableError(error);
      } finally { if(current===generation)busy=false; }
      if(current===generation&&showing&&selected)await showFile();
    }
    async function showFile() {
      const file=selected;
      const current=generation;
      try {
        const result=await api.previewLocalFile(root.key,[...path,file.name],version);
        if(current!==generation||selected!==file||!showing)return;
        if(result.unchanged)return;
        version=result.version;
        const element=node(result.kind==='text'?'pre':result.kind==='image'?'img':result.kind);
        if(result.kind==='text')element.textContent=result.text;
        else {
          element.src=result.url;
          if(result.kind==='image')element.alt=file.name;
          else element.controls=true;
          element.addEventListener('error',()=>{ if(preview.contains(element))preview.replaceChildren(node('p','widget-caption','This file could not be displayed. Open it externally.')); });
        }
        preview.replaceChildren(element);
      } catch(error) {
        if(current!==generation||selected!==file||!showing)return;
        version=undefined;
        preview.replaceChildren(node('p','widget-caption',readableError(error)));
      }
    }
    choose.addEventListener('click',async()=>{
      const current=++rootRequest;
      try {
        const selectedRoot=await api.chooseLocalFolder();
        if(current!==rootRequest)return;
        if(selectedRoot){root=selectedRoot;newFolder([]);}
      } catch(error){if(current===rootRequest)status.textContent=readableError(error);}
    });
    refresh.addEventListener('click',()=>void load());
    up.addEventListener('click',()=>newFolder(path.slice(0,-1)));
    files.addEventListener('change',()=>{
      const option=files.selectedOptions[0];
      selectEntry(option ? {name:option.value,directory:option.dataset.directory==='true'} : undefined);
    });
    function openSelection() {
      if(!selected)return;
      if(selected.directory)newFolder([...path,selected.name]);
      else {showing=true;controls();void showFile();}
    }
    files.addEventListener('dblclick',openSelection);
    files.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();openSelection();}});
    inside.addEventListener('click',openSelection);
    outside.addEventListener('click',()=>{if(selected&&!selected.directory)void api.openLocalFile(root.key,[...path,selected.name]).catch(error=>{status.textContent=readableError(error);});});
    close.addEventListener('click',()=>{resetPreview();controls();});
    controls();
    if(api.getInitialLocalFolder){
      const current=++rootRequest;
      status.textContent='Opening your last folder…';
      void api.getInitialLocalFolder().then(initialRoot=>{
        if(current!==rootRequest||!initialRoot)return;
        root=initialRoot;newFolder([]);
      }).catch(error=>{
        if(current===rootRequest)status.textContent=readableError(error);
      });
    }
    const timer=setInterval(()=>{
      if(!panel.isConnected)clearInterval(timer);
      else if(!document.hidden&&!panel.closest('.widget')?.hidden)void load();
    },1000);
  },
};
