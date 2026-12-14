  // 91.7.8 - A RUN OF SONGS GETS A CARD, NOT A CLIPPED PILL.
  // The pill is two 12px/10.5px lines in a 74vw box with an ellipsis on each, so
  // a finished album read as "o songs added to your library - 4 f..." and the
  // only way in was a sentence about the bell. Many songs share one card now:
  // what the run is doing, how far it is, then Open library and Retry for the
  // songs that did not land. It is one story in one place from the first song to
  // the last, and nothing in it is cut off.
  var scBatchCardState = { el: null, timer: null, onRetry: null, onOpen: null };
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
      card.style.cssText = 'position:fixed;left:10px;right:10px;bottom:calc(84px + env(safe-area-inset-bottom));z-index:181;max-width:420px;margin:0 auto;background:var(--bg-raised);border:1px solid var(--line);border-radius:16px;padding:10px 12px 11px;box-shadow:0 14px 34px rgba(0,0,0,0.6);';
      card.innerHTML =
        '<div style="display:flex;align-items:flex-start;gap:8px;">' +
          '<div class="sc-bc-icon" style="font-size:16px;line-height:18px;flex-shrink:0;">⬇</div>' +
          '<div style="flex:1;min-width:0;">' +
            '<div class="sc-bc-title" style="font-size:13px;font-weight:700;color:var(--ink);line-height:1.3;overflow-wrap:anywhere;">Saving songs</div>' +
            '<div class="sc-bc-sub" style="font-size:11px;color:var(--ink-dim);line-height:1.35;margin-top:1px;overflow-wrap:anywhere;">Starting…</div>' +
          '</div>' +
          '<button class="sc-bc-cancel" type="button" style="flex-shrink:0;padding:6px 10px;border-radius:8px;border:1px solid var(--line);background:none;color:var(--ink-dim);font-size:10.5px;font-weight:600;cursor:pointer;">Cancel</button>' +
        '</div>' +
        '<div style="height:6px;border-radius:4px;background:rgba(255,255,255,0.08);overflow:hidden;margin-top:8px;"><div class="sc-bc-bar" style="height:100%;width:0%;background:var(--coral);transition:width 0.35s ease;"></div></div>' +
        '<div class="sc-bc-acts" style="display:none;flex-wrap:wrap;gap:6px;margin-top:9px;">' +
          '<button class="sc-bc-open" type="button" style="padding:7px 12px;border-radius:9px;border:none;background:var(--coral);color:#161616;font-size:11.5px;font-weight:700;cursor:pointer;">Open library</button>' +
          '<button class="sc-bc-retry" type="button" style="padding:7px 12px;border-radius:9px;border:1px solid var(--coral);background:none;color:var(--coral);font-size:11.5px;font-weight:700;cursor:pointer;">Retry</button>' +
          '<button class="sc-bc-close" type="button" style="padding:7px 12px;border-radius:9px;border:1px solid var(--line);background:none;color:var(--ink-dim);font-size:11.5px;font-weight:600;cursor:pointer;">Close</button>' +
        '</div>';
      document.body.appendChild(card);
      scBatchCardState.el = card;
      card.querySelector('.sc-bc-cancel').onclick = function(){
        scBatchCardClose();
        try{ scCancelConversion(); }catch(_bcc){}
      };
      card.querySelector('.sc-bc-close').onclick = function(){ scBatchCardClose(); };
    }
    if(scBatchCardState.timer){ clearTimeout(scBatchCardState.timer); scBatchCardState.timer = null; }
    scBatchCardState.onRetry = (typeof o.onRetry === 'function') ? o.onRetry : null;
    scBatchCardState.onOpen = (typeof o.onOpen === 'function') ? o.onOpen : null;
    var t = card.querySelector('.sc-bc-title');
    var s = card.querySelector('.sc-bc-sub');
    var b = card.querySelector('.sc-bc-bar');
    var acts = card.querySelector('.sc-bc-acts');
    var icon = card.querySelector('.sc-bc-icon');
    var cancelB = card.querySelector('.sc-bc-cancel');
    var openB = card.querySelector('.sc-bc-open');
    var retryB = card.querySelector('.sc-bc-retry');
    if(!fin){
      if(t) t.textContent = 'Saving ' + total + ' song' + (total === 1 ? '' : 's');
      if(s) s.textContent = done + ' of ' + total
        + (ok ? ' · ' + ok + ' saved' : '')
        + (fail ? ' · ' + fail + ' not found' : '');
      if(icon) icon.textContent = '⬇';
      if(cancelB) cancelB.style.display = '';
      if(acts) acts.style.display = 'none';
    } else {
      // One short sentence for what happened, then what to press. A run that
      // saved nothing says so by its own name, never by its count.
      if(o.cancelled){
        if(t) t.textContent = 'Stopped — ' + ok + ' of ' + total + ' saved';
      } else if(fail && ok){
        if(t) t.textContent = ok + ' of ' + total + ' saved';
      } else if(fail && !ok){
        if(t) t.textContent = (total > 1 ? 'None of those ' + total + ' saved' : 'That song did not save');
      } else {
        if(t) t.textContent = (total === 1 ? 'Your song is saved' : 'All ' + total + ' songs are saved');
      }
      if(s) s.textContent = fail
        ? (fail + ' not found · Retry tries only ' + (fail === 1 ? 'that one' : 'those'))
        : (ok ? 'In your library · no ads' : 'Nothing was added');
      if(icon) icon.textContent = fail ? '⚠' : '✅';
      if(cancelB) cancelB.style.display = 'none';
      if(acts) acts.style.display = 'flex';
      if(openB) openB.style.display = ok ? '' : 'none';
      if(retryB){ retryB.style.display = fail ? '' : 'none'; retryB.textContent = 'Retry ' + fail; }
      openB.onclick = function(){
        var fn = scBatchCardState.onOpen;
        scBatchCardClose();
        if(typeof fn === 'function'){ try{ fn(); }catch(_bco){} }
        else { try{ scOpenLibraryAfterDownload(); }catch(_bco2){} }
      };
      retryB.onclick = function(){
        var fn = scBatchCardState.onRetry;
        scBatchCardClose();
        if(typeof fn === 'function'){ try{ fn(); }catch(_bcr){} }
      };
    }
    if(b) b.style.width = (fin ? 100 : pct) + '%';
    // The shade stays one line and one count; the card carries the rest.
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

