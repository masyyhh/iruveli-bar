import React from 'react';
import {Search, Plus, Minus, Utensils, GlassWater} from 'lucide-react';
import {menuCategories, foodCategories} from '../shared/menu';

export function BeverageMenu({menuType, setMenuType, menu, category, setCategory, search, setSearch, cart, change, currency}) {
 const visibleMenu=menu.filter(item=>menuType==='food'?foodCategories.includes(item.category):!foodCategories.includes(item.category));
 const noun=menuType==='food'?'item':'drink';
 const categories=[...menuCategories.filter(c=>visibleMenu.some(item=>item.category===c)),...new Set(visibleMenu.map(item=>item.category).filter(c=>!menuCategories.includes(c)))];
 const filtered=visibleMenu.filter(item=>(category==='All items'||item.category===category)&&`${item.name} ${item.description} ${item.category}`.toLowerCase().includes(search.trim().toLowerCase()));
 return <section className="beverage-menu" aria-labelledby="beverage-title">
  <header className="menu-masthead"><p className="menu-kicker">RAALHU BAR / SUN SIYAM IRU VELI</p><h1 id="beverage-title">{menuType==='food'?'Food menu':'Beverage menu'}</h1><p className="menu-intro">{menuType==='food'?'Something good for your break.':'Choose your drink. We’ll take care of the rest.'}</p></header>
  <div className="menu-type-switch" role="group" aria-label="Menu type">{[['food','Food'],['drinks','Drinks']].map(([type,label])=><button key={type} aria-pressed={menuType===type} className={menuType===type?'selected':''} onClick={()=>{setMenuType(type);setCategory('All items');setSearch('');}}>{type==='food'?<Utensils size={16} aria-hidden="true"/>:<GlassWater size={16} aria-hidden="true"/>}{label}</button>)}</div>
  <div className="menu-tools"><label className="menu-search"><Search size={17}/><input aria-label="Search menu" placeholder={menuType==='food'?'Find a dish…':'Find a drink…'} value={search} onChange={e=>setSearch(e.target.value)}/></label><label className="menu-category"><span>Category</span><select aria-label="Filter by category" value={category} onChange={e=>setCategory(e.target.value)}><option>All items</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label></div>
  <div className="menu-results" aria-live="polite"><span>{`${filtered.length} ${noun}${filtered.length===1?'':'s'}`}</span><span>Prices in {currency}</span></div>
  <div className="menu-paper">{categories.filter(c=>filtered.some(item=>item.category===c)).map(c=><React.Fragment key={c}>
   {(c==='Coffee'||c==='Vodka')&&<p className="menu-group-label">{c==='Coffee'?'Hot Beverages':'Liquor'}</p>}
   <section className="beverage-section" aria-label={c}><h2>{c}<span>{filtered.filter(item=>item.category===c).length}</span></h2><div className="beverage-list">{filtered.filter(item=>item.category===c).map(item=><article className={`beverage-item ${!item.available?'unavailable':''}`} key={item.id}>
    <div className="beverage-copy"><div className="beverage-name-price"><h3>{item.name}</h3><span className="beverage-price" aria-label={`${currency} ${(item.price/100).toFixed(2)}`}>{new Intl.NumberFormat('en-US',{style:'currency',currency}).format(item.price/100)}</span></div>{item.description&&<p>{item.description}</p>}{!item.available&&<span className="availability-note">Currently unavailable</span>}</div>
    {cart[item.id]?<div className="quantity"><button aria-label={`Remove one ${item.name}`} onClick={()=>change(item.id,-1)}><Minus size={14}/></button><span aria-live="polite">{cart[item.id]}</span><button aria-label={`Add one ${item.name}`} disabled={!item.available||cart[item.id]>=20} onClick={()=>change(item.id,1)}><Plus size={14}/></button></div>:<button className="add-btn" disabled={!item.available} aria-label={`Add ${item.name}`} onClick={()=>change(item.id,1)}><Plus size={15}/><span>Add</span></button>}
   </article>)}</div></section>
  </React.Fragment>)}</div>
  {filtered.length===0&&<div className="empty-inline"><p>{visibleMenu.length===0&&menuType==='food'?'Food is coming to the menu.':'No matching '+noun+'s found.'}</p>{visibleMenu.length===0&&menuType==='food'?<p className="food-empty-note">Food items will appear here once the bar team adds them.</p>:<button className="text-button" onClick={()=>{setSearch('');setCategory('All items');}}>Show the full menu</button>}</div>}
  <footer className="beverage-footnote"><p>At cost, for our team.</p><p>Allergies or preferences? Let the bar team know.</p></footer>
 </section>;
}
