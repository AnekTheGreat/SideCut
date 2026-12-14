  // 92.0.0 - ONE PERSON, ONE NAME IN THE TOP ARTISTS LIST.
  // A track's artist tag often carries the producer with it: "Karan Aujla, Ikky",
  // "BK, Arsh Heer", or glued on with no comma at all - "Sukha Prodgk". Every
  // spelling was counted as a different person, so one artist filled half the
  // list. This learns the producer names out of the comma credits in the same
  // library, then counts every song under the artist it belongs to.
  // The patterns are built from a char code so this file carries no escapes.
  var SC_BS = String.fromCharCode(92);
  var SC_WS = new RegExp(SC_BS + 's+', 'g');
  var SC_CREDIT = new RegExp('[,&]|' + SC_BS + 's+(feat|ft)' + SC_BS + 's*[.]?' + SC_BS + 's+|' + SC_BS + 's+with' + SC_BS + 's+', 'i');
  var SC_JUNK = new RegExp('[^a-z0-9 ]+', 'g');
  var SC_PLAIN = new RegExp('[^a-z0-9]', 'g');
  function scProducerSet(tracks){
    var set = Object.create(null);
    function add(s){
      s = String(s || '').toLowerCase().replace(SC_JUNK, ' ').replace(SC_WS, ' ').trim();
      if(s) set[s] = 1;
    }
    (tracks || []).forEach(function(t){
      var a = String((t && t.artist) || '');
      var parts = a.split(SC_CREDIT);
      if(parts.length < 2) return;
      parts.slice(1).forEach(add);
    });
    return set;
  }
  // The artist of one credit: the part before the first credit separator, minus
  // a producer name that was glued on without one.
  function scArtistOf(name, producers){
    var raw = String(name || '').trim();
    if(!raw) return '';
    var first = raw.split(SC_CREDIT)[0].trim() || raw;
    var parts = first.split(SC_WS).filter(Boolean);
    while(parts.length > 1){
      var last = parts[parts.length - 1].toLowerCase().replace(SC_PLAIN, '');
      if(!last || !producers[last]) break;
      parts.pop();
    }
    return parts.join(' ').trim() || first;
  }
  // Every played song, one line per person, biggest first.
  function scArtistTotals(tracks){
    var list = tracks || [];
    var producers = scProducerSet(list);
    var perKey = Object.create(null);
    list.forEach(function(t){
      if(!t || !t.artist || !t.playCount) return;
      var artist = scArtistOf(t.artist, producers);
      var key = artist.toLowerCase().replace(SC_WS, ' ').trim();
      if(!key) return;
      var row = perKey[key];
      if(!row){ row = perKey[key] = { count: 0, names: Object.create(null) }; }
      row.count += t.playCount;
      row.names[artist] = (row.names[artist] || 0) + t.playCount;
    });
    var out = [];
    Object.keys(perKey).forEach(function(key){
      var row = perKey[key];
      var best = '', bestCount = -1, bestCaps = true;
      Object.keys(row.names).forEach(function(nm){
        var c = row.names[nm];
        var caps = nm === nm.toUpperCase() && nm !== nm.toLowerCase();
        // The spelling with the most plays names the line; on a tie the normal
        // spelling wins over the all-caps one ("Sukha", never "SUKHA").
        if(c > bestCount || (c === bestCount && bestCaps && !caps)){ best = nm; bestCount = c; bestCaps = caps; }
      });
      out.push([best || key, row.count]);
    });
    out.sort(function(a, b){ return b[1] - a[1] || String(a[0]).localeCompare(String(b[0])); });
    return out;
  }
  window.scArtistTotals = scArtistTotals;
  window.scArtistKey = function(name){
    return scArtistOf(name, scProducerSet(typeof allTracks !== 'undefined' ? allTracks : []))
      .toLowerCase().replace(SC_WS, ' ').trim();
  };
