import { defineProductModule } from '../routing'
import NotesPage from './notes/NotesPage'

export const product = defineProductModule({
  homePath: '/notes',
  routes: [{ path: '/notes', component: NotesPage }],
})
