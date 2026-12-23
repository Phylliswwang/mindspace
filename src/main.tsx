import { createRoot } from 'react-dom/client';
import '@xyflow/react/dist/style.css';
import './styles/global.css';
import App from './App';
import { installDebugHooks } from './lib/debug';

const container = document.getElementById('root');
if (!container) {
  throw new Error('MindSpace 根节点 #root 不存在');
}

installDebugHooks();
createRoot(container).render(<App />);
