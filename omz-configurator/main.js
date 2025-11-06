const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile('index.html');

  // mainWindow.webContents.openDevTools();

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.on('ready', createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow();
  }
});

// IPC handlers
ipcMain.handle('get-zshrc-path', async () => {
  const homeDir = require('os').homedir();
  return path.join(homeDir, '.zshrc');
});

ipcMain.handle('read-zshrc', async (event, filePath) => {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return content;
  } catch (error) {
    console.error('Error reading .zshrc:', error);
    throw error;
  }
});

ipcMain.handle('write-zshrc', async (event, filePath, content) => {
  try {
    fs.writeFileSync(filePath, content, 'utf8');
    return true;
  } catch (error) {
    console.error('Error writing .zshrc:', error);
    throw error;
  }
});

ipcMain.handle('get-themes', async () => {
  const themesDir = path.join(__dirname, '..', 'themes');
  try {
    const files = fs.readdirSync(themesDir);
    const themes = files
      .filter(file => file.endsWith('.zsh-theme'))
      .map(file => file.replace('.zsh-theme', ''));
    return themes;
  } catch (error) {
    console.error('Error reading themes:', error);
    throw error;
  }
});

ipcMain.handle('get-plugins', async () => {
  const pluginsDir = path.join(__dirname, '..', 'plugins');
  try {
    const files = fs.readdirSync(pluginsDir);
    const plugins = files.filter(file => {
      const pluginPath = path.join(pluginsDir, file);
      return fs.statSync(pluginPath).isDirectory() &&
             (fs.existsSync(path.join(pluginPath, `${file}.plugin.zsh`)) ||
              fs.existsSync(path.join(pluginPath, `_${file}`)));
    });
    return plugins;
  } catch (error) {
    console.error('Error reading plugins:', error);
    throw error;
  }
});

ipcMain.handle('get-current-theme', async (event, zshrcContent) => {
  const themeMatch = zshrcContent.match(/ZSH_THEME="([^"]+)"/);
  return themeMatch ? themeMatch[1] : 'robbyrussell';
});

ipcMain.handle('get-current-plugins', async (event, zshrcContent) => {
  const pluginsMatch = zshrcContent.match(/plugins=\(([^)]+)\)/);
  if (pluginsMatch) {
    return pluginsMatch[1].split(/\s+/).filter(plugin => plugin);
  }
  return ['git'];
});

ipcMain.handle('update-theme', async (event, zshrcContent, newTheme) => {
  if (zshrcContent.match(/ZSH_THEME="([^"]+)"/)) {
    return zshrcContent.replace(/ZSH_THEME="([^"]+)"/, `ZSH_THEME="${newTheme}"`);
  }
  // If no theme found, add it after ZSH export
  const zshExportMatch = zshrcContent.match(/(export ZSH="[^"]+")/);
  if (zshExportMatch) {
    return zshrcContent.replace(zshExportMatch[1], `${zshExportMatch[1]}\nZSH_THEME="${newTheme}"`);
  }
  // If no ZSH export found, add both
  return `export ZSH="$HOME/.oh-my-zsh"\nZSH_THEME="${newTheme}"\n${zshrcContent}`;
});

ipcMain.handle('update-plugins', async (event, zshrcContent, newPlugins) => {
  const pluginsString = newPlugins.join(' ');
  if (zshrcContent.match(/plugins=\(([^)]+)\)/)) {
    return zshrcContent.replace(/plugins=\(([^)]+)\)/, `plugins=(${pluginsString})`);
  }
  // If no plugins found, add it after theme
  const themeMatch = zshrcContent.match(/(ZSH_THEME="[^"]+")/);
  if (themeMatch) {
    return zshrcContent.replace(themeMatch[1], `${themeMatch[1]}\nplugins=(${pluginsString})`);
  }
  // If no theme found, add after ZSH export
  const zshExportMatch = zshrcContent.match(/(export ZSH="[^"]+")/);
  if (zshExportMatch) {
    return zshrcContent.replace(zshExportMatch[1], `${zshExportMatch[1]}\nplugins=(${pluginsString})`);
  }
  // If nothing found, add at the beginning
  return `export ZSH="$HOME/.oh-my-zsh"\nplugins=(${pluginsString})\n${zshrcContent}`;
});

ipcMain.handle('get-aliases', async (event, zshrcContent) => {
  const aliasLines = zshrcContent
    .split('\n')
    .filter(line => line.trim().startsWith('alias '))
    .map(line => {
      const parts = line.trim().split(/=(.+)/);
      if (parts.length >= 3) {
        const aliasName = parts[0].replace('alias ', '').trim();
        const aliasValue = parts[1].trim().replace(/^["\']|["\']$/g, '');
        return { name: aliasName, value: aliasValue };
      }
      return null;
    })
    .filter(alias => alias !== null);
  return aliasLines;
});

ipcMain.handle('update-aliases', async (event, zshrcContent, aliases) => {
  // Remove existing aliases
  let newContent = zshrcContent
    .split('\n')
    .filter(line => !line.trim().startsWith('alias '))
    .join('\n');
  
  // Add new aliases
  const aliasLines = aliases.map(alias => 
    `alias ${alias.name}="${alias.value}"`
  ).join('\n');
  
  // Find the user configuration section
  const userConfigMatch = newContent.match(/(# User configuration)/);
  if (userConfigMatch) {
    const index = newContent.indexOf(userConfigMatch[1]);
    return newContent.slice(0, index + userConfigMatch[1].length) + 
           `\n\n${aliasLines}` + 
           newContent.slice(index + userConfigMatch[1].length);
  }
  
  // If no user configuration section found, add at the end
  return newContent + `\n\n# User aliases\n${aliasLines}`;
});