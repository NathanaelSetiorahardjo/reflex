// Local storage for athletes and the incident log (this phone only).
R.store = {
  get(k, d){ try{ const v = localStorage.getItem('reflex_' + k); return v ? JSON.parse(v) : d }catch(e){ return d } },
  set(k, v){ try{ localStorage.setItem('reflex_' + k, JSON.stringify(v)) }catch(e){} },
};
R.data = {
  athletes: R.store.get('athletes', null) || [
    { id:1, name:'Richard', age:20, sport:'Basketball', pos:'Point guard',
      baseline:{ rtMean:342, rtSD:41, acc:100, latency:228, amplitude:36.5, mcv:118, mdv:52 } },
    { id:2, name:'Bradley', age:20, sport:'Basketball', pos:'Forward', baseline:null } ],
  logs: R.store.get('logs', []),
  save(){ R.store.set('athletes', this.athletes); R.store.set('logs', this.logs) },
};
