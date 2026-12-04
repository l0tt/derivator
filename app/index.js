import { registerRootComponent } from 'expo';

// Must be imported first: registers the background location task
// so iOS can deliver GPS points even when the app was relaunched in background.
import './src/tracking';

import App from './App';

registerRootComponent(App);
