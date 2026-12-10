import draft from './draft.json';
import fieldNotes from './fieldNotes.json';
import fieldUi from './fieldUi';
import menu from './menu';
import combat from './combat';
import modes from './modes';
import opening from './opening';
import stories from './stories';
import chapterBriefings from './chapterBriefings.json';

// Reviewed copy has priority over the offline translation of less common scenes.
export default Object.assign(Object.create(null) as Record<string,string>,draft,fieldNotes,combat,modes,menu,stories,opening,chapterBriefings,fieldUi);
