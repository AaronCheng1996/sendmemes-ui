import { createApp } from 'vue'

import './viewer.css'
import App from './App.vue'
import router from './router'
import { consumePairingLink } from './session'

// Read a pairing link before the router's guard decides where to go.
consumePairingLink()

createApp(App).use(router).mount('#viewer')
