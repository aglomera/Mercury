"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AGENT_TOOLS = void 0;
exports.findToolDefinition = findToolDefinition;
exports.summarizeToolAction = summarizeToolAction;
exports.executeTool = executeTool;
const filesystem_1 = require("../linux/filesystem");
exports.AGENT_TOOLS = [
    {
        name: 'take_screenshot',
        description: 'Captura a tela atual do computador Linux para inspecionar janelas, botões e conteúdo visual.',
        parameters: {
            type: 'object',
            properties: {
                quality: { type: 'number', description: 'Qualidade JPEG (30-95). Padrão: 70.' },
            },
        },
        readOnly: true,
        risk: 'low',
    },
    {
        name: 'mouse_move',
        description: 'Move o ponteiro do mouse para as coordenadas (x, y). Use normalized=true para valores entre 0.0 e 1.0.',
        parameters: {
            type: 'object',
            properties: {
                x: { type: 'number', description: 'Posição X (pixel ou 0.0..1.0 se normalized=true).' },
                y: { type: 'number', description: 'Posição Y (pixel ou 0.0..1.0 se normalized=true).' },
                normalized: { type: 'boolean', description: 'Se verdadeiro, interpreta x/y como fração da tela.' },
            },
            required: ['x', 'y'],
        },
        risk: 'medium',
    },
    {
        name: 'mouse_click',
        description: 'Clica com o mouse em (x, y) opcional ou na posição atual.',
        parameters: {
            type: 'object',
            properties: {
                x: { type: 'number', description: 'Posição X opcional.' },
                y: { type: 'number', description: 'Posição Y opcional.' },
                button: { type: 'string', description: 'left, right ou middle.' },
                clicks: { type: 'number', description: 'Número de cliques (1 ou 2).' },
                normalized: { type: 'boolean', description: 'Se verdadeiro, interpreta x/y como fração da tela (0..1).' },
            },
        },
        risk: 'medium',
    },
    {
        name: 'mouse_drag',
        description: 'Arrasta o mouse de (fromX, fromY) até (toX, toY).',
        parameters: {
            type: 'object',
            properties: {
                fromX: { type: 'number' },
                fromY: { type: 'number' },
                toX: { type: 'number' },
                toY: { type: 'number' },
                normalized: { type: 'boolean' },
            },
            required: ['fromX', 'fromY', 'toX', 'toY'],
        },
        risk: 'medium',
    },
    {
        name: 'mouse_scroll',
        description: 'Rola a tela vertical ou horizontalmente.',
        parameters: {
            type: 'object',
            properties: {
                deltaY: { type: 'number', description: 'Positivo rola para baixo, negativo para cima.' },
                deltaX: { type: 'number', description: 'Positivo rola para direita, negativo para esquerda.' },
            },
            required: ['deltaY'],
        },
        risk: 'low',
    },
    {
        name: 'keyboard_type',
        description: 'Digita texto usando o teclado virtual no campo em foco.',
        parameters: {
            type: 'object',
            properties: {
                text: { type: 'string', description: 'Texto a ser digitado.' },
            },
            required: ['text'],
        },
        risk: 'medium',
    },
    {
        name: 'keyboard_hotkey',
        description: 'Pressiona uma tecla ou atalho de teclado, ex.: ["ctrl", "c"], ["alt", "Tab"], ["Return"].',
        parameters: {
            type: 'object',
            properties: {
                keys: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'Lista de teclas do atalho.',
                },
            },
            required: ['keys'],
        },
        risk: 'medium',
    },
    {
        name: 'list_windows',
        description: 'Lista todas as janelas e aplicativos gráficos abertos no desktop Linux.',
        parameters: {
            type: 'object',
            properties: {},
        },
        readOnly: true,
        risk: 'low',
    },
    {
        name: 'focus_window',
        description: 'Traz uma janela aberta para frente usando o ID retornado por list_windows.',
        parameters: {
            type: 'object',
            properties: {
                id: { type: 'string', description: 'ID da janela.' },
            },
            required: ['id'],
        },
        risk: 'low',
    },
    {
        name: 'close_window',
        description: 'Fecha uma janela aberta pelo seu ID.',
        parameters: {
            type: 'object',
            properties: {
                id: { type: 'string', description: 'ID da janela.' },
            },
            required: ['id'],
        },
        risk: 'medium',
    },
    {
        name: 'open_app',
        description: 'Abre um aplicativo no computador Linux (ex.: firefox, code, nautilus, gnome-terminal).',
        parameters: {
            type: 'object',
            properties: {
                command: { type: 'string', description: 'Executável do aplicativo.' },
                args: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'Argumentos opcionais.',
                },
            },
            required: ['command'],
        },
        risk: 'medium',
    },
    {
        name: 'run_terminal',
        description: 'Executa um comando no terminal bash do Debian e retorna stdout, stderr e código de saída.',
        parameters: {
            type: 'object',
            properties: {
                command: { type: 'string', description: 'Comando shell a executar.' },
                cwd: { type: 'string', description: 'Diretório de trabalho opcional.' },
            },
            required: ['command'],
        },
        risk: 'high',
    },
    {
        name: 'list_dir',
        description: 'Lista arquivos e pastas de um diretório.',
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'Caminho da pasta (ex.: ~ ou /home/usuario/Documentos).' },
            },
            required: ['path'],
        },
        readOnly: true,
        risk: 'low',
    },
    {
        name: 'read_file',
        description: 'Lê o conteúdo de um arquivo de texto.',
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'Caminho do arquivo.' },
            },
            required: ['path'],
        },
        readOnly: true,
        risk: 'low',
    },
    {
        name: 'write_file',
        description: 'Cria ou sobrescreve um arquivo de texto no computador.',
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'Caminho do arquivo.' },
                content: { type: 'string', description: 'Conteúdo completo a gravar.' },
            },
            required: ['path', 'content'],
        },
        risk: 'high',
    },
];
function findToolDefinition(name) {
    return exports.AGENT_TOOLS.find((t) => t.name === name);
}
function summarizeToolAction(name, args) {
    switch (name) {
        case 'take_screenshot':
            return 'Capturar screenshot da tela';
        case 'mouse_move':
            return `Mover mouse para (${String(args.x)}, ${String(args.y)})`;
        case 'mouse_click':
            return `Clicar (${String(args.button ?? 'left')}, ${String(args.clicks ?? 1)}x)${args.x !== undefined ? ` em (${String(args.x)}, ${String(args.y)})` : ''}`;
        case 'mouse_drag':
            return `Arrastar mouse de (${String(args.fromX)}, ${String(args.fromY)}) até (${String(args.toX)}, ${String(args.toY)})`;
        case 'mouse_scroll':
            return `Rolar tela (deltaY=${String(args.deltaY)})`;
        case 'keyboard_type':
            return `Digitar texto: "${String(args.text ?? '').slice(0, 60)}"`;
        case 'keyboard_hotkey':
            return `Pressionar atalho: ${Array.isArray(args.keys) ? args.keys.join(' + ') : String(args.keys ?? '')}`;
        case 'list_windows':
            return 'Listar janelas abertas';
        case 'focus_window':
            return `Focar janela ${String(args.id ?? '')}`;
        case 'close_window':
            return `Fechar janela ${String(args.id ?? '')}`;
        case 'open_app':
            return `Abrir aplicativo: ${String(args.command ?? '')}`;
        case 'run_terminal':
            return `Executar comando no terminal: ${String(args.command ?? '').slice(0, 120)}`;
        case 'list_dir':
            return `Listar diretório: ${String(args.path ?? '')}`;
        case 'read_file':
            return `Ler arquivo: ${String(args.path ?? '')}`;
        case 'write_file':
            return `Gravar arquivo: ${String(args.path ?? '')}`;
        default:
            return `Executar ação ${name}`;
    }
}
async function executeTool(name, args, toolbox) {
    switch (name) {
        case 'take_screenshot': {
            const frame = await toolbox.screen.capture({
                quality: typeof args.quality === 'number' ? args.quality : 70,
                maxWidth: 1280,
            });
            return {
                content: `Screenshot capturado (${frame.width}x${frame.height}, ${frame.mimeType}).`,
                image: { mimeType: frame.mimeType, base64: frame.base64 },
            };
        }
        case 'mouse_move': {
            const pos = await toolbox.input.moveMouse(Number(args.x), Number(args.y), Boolean(args.normalized));
            return { content: `Mouse movido para (${pos.x}, ${pos.y}).` };
        }
        case 'mouse_click': {
            const res = await toolbox.input.clickMouse({
                x: typeof args.x === 'number' ? args.x : undefined,
                y: typeof args.y === 'number' ? args.y : undefined,
                button: args.button ?? 'left',
                clicks: typeof args.clicks === 'number' ? args.clicks : 1,
                normalized: Boolean(args.normalized),
            });
            return { content: `Clique executado: ${JSON.stringify(res)}` };
        }
        case 'mouse_drag': {
            await toolbox.input.dragMouse({
                fromX: Number(args.fromX),
                fromY: Number(args.fromY),
                toX: Number(args.toX),
                toY: Number(args.toY),
                normalized: Boolean(args.normalized),
            });
            return { content: 'Arraste do mouse concluído.' };
        }
        case 'mouse_scroll': {
            await toolbox.input.scroll(Number(args.deltaY ?? 0), Number(args.deltaX ?? 0));
            return { content: 'Rolagem concluída.' };
        }
        case 'keyboard_type': {
            await toolbox.input.typeText(String(args.text ?? ''));
            return { content: 'Texto digitado.' };
        }
        case 'keyboard_hotkey': {
            const keys = Array.isArray(args.keys) ? args.keys.map(String) : [String(args.keys ?? '')];
            await toolbox.input.pressKeys(keys);
            return { content: `Atalho pressionado: ${keys.join('+')}` };
        }
        case 'list_windows': {
            const windows = await toolbox.windows.listWindows();
            return { content: JSON.stringify(windows, null, 2) };
        }
        case 'focus_window': {
            await toolbox.windows.focusWindow(String(args.id ?? ''));
            return { content: `Janela ${String(args.id)} focada.` };
        }
        case 'close_window': {
            await toolbox.windows.closeWindow(String(args.id ?? ''));
            return { content: `Janela ${String(args.id)} fechada.` };
        }
        case 'open_app': {
            const argList = Array.isArray(args.args) ? args.args.map(String) : [];
            const launched = await toolbox.windows.launchApp(String(args.command ?? ''), argList);
            return { content: `Aplicativo iniciado: ${JSON.stringify(launched)}` };
        }
        case 'run_terminal': {
            const result = await toolbox.terminal.exec(String(args.command ?? ''), {
                cwd: typeof args.cwd === 'string' ? args.cwd : undefined,
            });
            return { content: JSON.stringify(result, null, 2) };
        }
        case 'list_dir': {
            const entries = await (0, filesystem_1.listDirectory)(String(args.path ?? '~'));
            return { content: JSON.stringify(entries, null, 2) };
        }
        case 'read_file': {
            const file = await (0, filesystem_1.readTextFile)(String(args.path ?? ''));
            return { content: JSON.stringify(file) };
        }
        case 'write_file': {
            const written = await (0, filesystem_1.writeTextFile)(String(args.path ?? ''), String(args.content ?? ''));
            return { content: JSON.stringify(written) };
        }
        default:
            throw new Error(`Ferramenta desconhecida: ${name}`);
    }
}
