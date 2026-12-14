  // 91.7.10 - THE CARD IS A STRIP, NOT A PANEL.
  // 91.7.8's card was about 90px tall and was pinned 84px from the bottom of the
  // screen, which on a phone is inside the player bar: it covered the bottom row
  // of tiles and the controls of the song you were playing. This one is a single
  // short line - what is happening, how far it is, and one small button - with a
  // 3px bar under it. It measures the player and sits just above it, so it never
  // covers the player or the row of tiles you scroll with.
  var scBatchCardState = { el: null, timer: null, onRetry: null, onOpen: null };
  // Just above the player, whatever height the player has on this screen.
  function scBatchCardPlace(el){
    var gap = 96;
    try{
      var np = document.getElementById('nowPlaying');
      if(np){
        var r = np.getBoundingClientRect();
        if(r.height > 20) gap = Math.round(window.innerHeight - r.top) + 8;
      }
    }catch(_bpl){}
    el.style.bottom = 'calc(' + gap + 'px + env(safe-area-inset-bottom))';
  }
  function scBatchCardClose(){
    var el = scBatchCardState.el;
    if(el && el.parentNode) el.parentNode.removeChild(el);
    scBatchCardState.el = null;
    scBatchCardState.onRetry = null;
    scBatchCardState.onOpen = null;
    if(scBatchCardState.timer){ clearTimeout(scBatchCardState.timer); scBatchCardState.timer = null; }
  }
  function scBatchCard(mode, o){
    o = o || {};
    if(mode === 'close'){ scBatchCardClose(); return; }
    var total = Math.max(0, Number(o.total) || 0);
    var done = Math.min(total, Math.max(0, Number(o.done) || 0));
    var ok = Math.max(0, Number(o.ok) || 0);
    var fail = Math.max(0, Number(o.failed) || 0);
    var pct = Math.max(0, Math.min(100, Number(o.pct) || 0));
    var fin = mode === 'done';
    var card = scBatchCardState.el;
    if(!card){
      card = document.createElement('div');
      card.id = 'scBatchCard';
      card.setAttribute('role', 'status');
      card.style.cssText = 'position:fixed;left:10px;right:10px;z-index:300;max-width:340px;margin:0 auto;background:var(--bg-raised);border:1px solid var(--line);border-radius:13px;padding:8px 9px 7px;box-shadow:0 8px 20px rgba(0,0,0,0.5);';
      card.innerHTML =
        '<div style="display:flex;align-items:center;gap:6px;">' +
          '<span class="sc-bc-icon" style="font-size:12px;line-height:1;flex-shrink:0;">&#x2B07;</span>' +
          '<span class="sc-bc-title" style="font-size:12px;font-weight:700;color:var(--ink);line-height:1.2;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Saving songs</span>' +
          '<span class="sc-bc-count" style="font-size:10.5px;color:var(--ink-dim);line-height:1;flex-shrink:0;">0/0</span>' +
          '<button class="sc-bc-open" type="button" style="display:none;flex-shrink:0;padding:4px 8px;border-radius:7px;border:none;background:var(--coral);color:#161616;font-size:10.5px;font-weight:700;cursor:pointer;">Library</button>' +
          '<button class="sc-bc-retry" type="button" style="display:none;flex-shrink:0;padding:4px 8px;border-radius:7px;border:1px solid var(--coral);background:none;color:var(--coral);font-size:10.5px;font-weight:700;cursor:pointer;">Retry</button>' +
          '<button class="sc-bc-cancel" type="button" aria-label="Cancel" style="flex-shrink:0;width:20px;height:20px;padding:0;border-radius:50%;border:1px solid var(--line);background:none;color:var(--ink-dim);font-size:11px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;">&#xD7;</button>' +
        '</div>' +
        '<div style="height:3px;border-radius:2px;background:rgba(255,255,255,0.09);overflow:hidden;margin-top:6px;"><div class="sc-bc-bar" style="height:100%;width:0%;background:var(--coral);transition:width 0.35s ease;"></div></div>';
      document.body.appendChild(card);
      scBatchCardState.el = card;
    }
    scBatchCardPlace(card);
    if(scBatchCardState.timer){ clearTimeout(scBatchCardState.timer); scBatchCardState.timer = null; }
    scBatchCardState.onRetry = (typeof o.onRetry === 'function') ? o.onRetry : null;
    scBatchCardState.onOpen = (typeof o.onOpen === 'function') ? o.onOpen : null;
    var icon = card.querySelector('.sc-bc-icon');
    var t = card.querySelector('.sc-bc-title');
    var c = card.querySelector('.sc-bc-count');
    var b = card.querySelector('.sc-bc-bar');
    var cancelB = card.querySelector('.sc-bc-cancel');
    var openB = card.querySelector('.sc-bc-open');
    var retryB = card.querySelector('.sc-bc-retry');
    if(!fin){
      if(icon) icon.textContent = String.fromCharCode(0x2b07);
      if(t) t.textContent = 'Saving ' + total + ' song' + (total === 1 ? '' : 's');
      if(c){ c.textContent = done + '/' + total; c.style.display = ''; }
      if(openB) openB.style.display = 'none';
      if(retryB) retryB.style.display = 'none';
      if(cancelB){
        cancelB.style.display = 'flex';
        cancelB.setAttribute('aria-label', 'Cancel');
        cancelB.onclick = function(){
          scBatchCardClose();
          try{ scCancelConversion(); }catch(_bcc){}
        };
      }
    } else {
      // One short sentence for what happened, then what to press. A run that
      // saved nothing says so by its own name, never by its count.
      if(o.cancelled){
        if(t) t.textContent = 'Stopped - ' + ok + ' of ' + total + ' saved';
      } else if(fail && ok){
        if(t) t.textContent = ok + ' of ' + total + ' saved';
      } else if(fail && !ok){
        if(t) t.textContent = (total > 1 ? 'None of those ' + total + ' saved' : 'That song did not save');
      } else {
        if(t) t.textContent = (total === 1 ? 'Your song is saved' : 'All ' + total + ' songs are saved');
      }
      if(c){ c.textContent = ''; c.style.display = 'none'; }
      if(icon) icon.textContent = fail ? String.fromCharCode(0x26a0) : String.fromCharCode(0x2705);
      if(openB){
        openB.style.display = ok ? '' : 'none';
        openB.onclick = function(){
          var fn = scBatchCardState.onOpen;
          scBatchCardClose();
          if(typeof fn === 'function'){ try{ fn(); }catch(_bco){} }
          else { try{ scOpenLibraryAfterDownload(); }catch(_bco2){} }
        };
      }
      if(retryB){
        retryB.style.display = fail ? '' : 'none';
        retryB.textContent = 'Retry ' + fail;
        retryB.onclick = function(){
          var fn = scBatchCardState.onRetry;
          scBatchCardClose();
          if(typeof fn === 'function'){ try{ fn(); }catch(_bcr){} }
        };
      }
      if(cancelB){
        cancelB.style.display = 'flex';
        cancelB.setAttribute('aria-label', 'Close');
        cancelB.onclick = function(){ scBatchCardClose(); };
      }
    }
    if(b) b.style.width = (fin ? 100 : pct) + '%';
    // The shade stays one line and one count; the strip carries the rest.
    try{
      scNotifyProgress('SideCut', fin
        ? (fail ? ok + ' of ' + total + ' saved' : (total === 1 ? 'Your song is saved' : 'All ' + total + ' songs are saved'))
        : 'Saving ' + total + ' song' + (total === 1 ? '' : 's'), fin ? 100 : pct, fin);
    }catch(_bcn){}
    // A run that saved everything leaves on its own; one that lost songs stays
    // until it is read, because that is the one that needs an answer.
    if(fin && !fail && !o.cancelled){
      scBatchCardState.timer = setTimeout(function(){ scBatchCardClose(); }, 12000);
    }
  }
