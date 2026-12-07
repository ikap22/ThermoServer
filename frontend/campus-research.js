// Cited research for the selected mapped campus, alongside its observations.
window.CampusResearch = (() => {
  let sourcePromise;
  let version = 0;
  const node = (tag,text,className) => {const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;};
  const link = (text,url) => {const el=node('a',text);el.href=url;el.target='_blank';el.rel='noopener noreferrer';return el;};
  const signed = value => `${value>=0?'+':'−'}${Math.abs(value).toFixed(2)}°C`;
  const date = value => new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(`${value}T12:00:00Z`));
  async function load(){
    if(!sourcePromise)sourcePromise=fetch('research-sources.json').then(response=>{if(!response.ok)throw new Error('Research sources unavailable');return response.json();}).catch(error=>{sourcePromise=null;throw error;});
    return sourcePromise;
  }
  async function render(container,id,record,year,years){
    const request=++version;
    container.replaceChildren(node('p','Loading cited campus records…','fine'));
    try{
      const data=await load();if(request!==version)return;
      const site=data.campuses.find(site=>site.id===id);if(!site)throw new Error('No campus record');
      container.replaceChildren();
      const index=years.indexOf(year),a=record.series.A_core[index],c1=record.series.C1_rangeland[index],c2=record.series.C2_cropland[index];
      const local=node('section',undefined,'campus-research-section');
      local.append(node('span','ThermoServer observation','research-badge'),node('h3',`Satellite findings · ${year}`),
        node('p',`Zone A averages ${a.toFixed(2)}°C. Its difference from the low-NDVI reference is ${signed(a-c1)}; from the high-NDVI reference, ${signed(a-c2)}.`),
        node('p','The contrast depends on the reference group. This does not establish how much heat came from data-center operations.','fine'));
      container.append(local);
      const records=node('section',undefined,'campus-research-section');records.append(node('h3','Public records & operator statements'),node('p',`Public-record name: ${site.record_name}`,'fine'));
      for(const item of site.records){
        const source=data.sources[item.source],entry=node('article',undefined,'campus-record');
        entry.append(node('span',source.kind,`research-badge${source.kind==='Operator statement'?' operator':''}`),node('p',item.text),link(source.title+' ↗',source.url),
          node('p',`${source.publisher} · ${source.published_on?'Record dated '+date(source.published_on):'Undated page'} · checked ${date(data.checked_on)}`,'source-date'));
        records.append(entry);
      }
      container.append(records);
      const limits=node('section',undefined,'campus-research-section');limits.append(node('h3','What remains unknown'),node('p',site.gaps),
        node('p','The study uses current mapped boundaries and names across 2008–2026. NDVI groups are vegetation proxies. Selected-scene summer composites do not measure air temperature, electricity use, noise, or health outcomes.','fine'));
      container.append(limits);
      const notes=node('section',undefined,'campus-research-section');notes.append(node('h3','How to read these sources'),
        node('p','Permits establish authorizations and conditions, not actual emissions or current compliance. Operator capacity statements are not measurements of electricity consumption. These are selected records, not a complete or live investigation.','fine'),
        link('Washington Ecology data-center records ↗',data.sources.ecology.url),node('br'),link('Landsat dataset documentation ↗',data.sources.usgs.url),
        node('p',`Sources checked ${date(data.checked_on)}. ThermoServer is independent. The source-linked approach was inspired by Brockovich Data Center Reporting; no community submissions have been imported.`,'fine'),
        link('Related public reporting: Brockovich ↗',data.sources.brockovich.url));
      const download=node('a','Open the source index');download.href='research-sources.json';notes.append(node('br'),download);container.append(notes);
    }catch(error){if(request===version)container.replaceChildren(node('p','Campus research could not load. Reopen the campus to retry. The measurement charts remain available.','fine'));}
  }
  return {render};
})();
