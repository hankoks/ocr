import './style.css';
import './fonts.css';
import { mountReactApp } from './ReactApp.jsx';
import useStore from './store.js';

// Mount React Root
mountReactApp();

// Expose store to window for easy debugging
window.useStore = useStore;
