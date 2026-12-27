"use strict";

var esl = require('eslint');
var multilang = require('multilang');
var fs = require('fs-extra');
var Path = require('path');
var semver = require('semver');
var ignore = require('ignore').default;

/**
 *
 * @param {PackageJson} packageJson
 * @returns boolean
 */
function testAppVeyor(packageJson){
    return !!packageJson?.['qa-control']?.["test-appveyor"];
}

// los tests usan PostgreSQL si qa-control.gha lo declara (vacío o 'no': sin PostgreSQL, igual que en los workflows)
/**
 * @param {PackageJson} packageJson
 * @returns {boolean}
 */
function usingPostgres(packageJson){
    var gha = packageJson?.['qa-control']?.gha;
    return !!gha && typeof gha === 'object' && gha.postgres != null && gha.postgres !== '' && gha.postgres !== 'no';
}

// el appveyor.yml esperado: el template, y si los tests usan PostgreSQL, seguido del sufijo que lo levanta
/**
 * @param {PackageJson} packageJson
 * @returns {string}
 */
function appveyorTemplate(packageJson){
    var template = fs.readFileSync(Path.join(__dirname, '../../appveyor.yml'), 'utf8');
    if(!usingPostgres(packageJson)) { return template; }
    return template + fs.readFileSync(Path.join(__dirname, '../../appveyor-postgres-sufix.yml'), 'utf8');
}

var customMarker = /^([ ]*)# custom:\s*$/;

// quita del appveyor.yml las partes propias del proyecto: cada bloque empieza con una línea "# custom:" (que puede
// estar indentada) y sigue con las líneas de igual o mayor indentación; las líneas vacías del medio no lo cortan
/**
 * @param {string} content
 * @returns {string}
 */
function removeCustomBlocks(content){
    var result = [];
    var customIndent = null;
    var pendingEmptyLines = [];
    content.split(/\r?\n/).forEach(function(line) {
        var marker = customMarker.exec(line);
        if(marker) {
            customIndent = marker[1].length;
            pendingEmptyLines = [];
            return;
        }
        if(customIndent !== null) {
            if(line.trim() === '') { pendingEmptyLines.push(line); return; }
            if(/^[ ]*/.exec(line)[0].length >= customIndent) { pendingEmptyLines = []; return; }
            customIndent = null;
            result = result.concat(pendingEmptyLines);
            pendingEmptyLines = [];
        }
        result.push(line);
    });
    return result.concat(pendingEmptyLines).join('\n');
}

// el perfil "minimum" no exige configuración de lint
/**
 * @param {PackageJson} packageJson
 * @returns {boolean}
 */
function usingLintConfig(packageJson){
    var qaSection = packageJson?.['qa-control'];
    return !!qaSection && qaSection.profile !== 'minimum';
}

// usa TypeScript si lo declara en dependencies o devDependencies (tenerlo como peerDependency no
// implica tener código .ts)
/**
 * @param {PackageJson} packageJson
 * @returns {boolean}
 */
function usingTypeScript(packageJson){
    return !!(packageJson?.dependencies?.typescript || packageJson?.devDependencies?.typescript);
}

// versión que qa-control declara (y con la que prueba) en sus propias devDependencies
/**
 * @param {string} name
 * @returns {string}
 */
function qaControlDevDependency(name){
    var version = fs.readJsonSync(Path.join(__dirname, '../../package.json')).devDependencies?.[name];
    if(!version) { throw new Error('qa-control: lack of "'+name+'" in its own devDependencies'); }
    return version;
}

var initTemplateDir = Path.join(__dirname, '../init-template');

// el eslint.config.cjs del template; si el proyecto usa TypeScript, con el bloque que analiza
// los .ts (eslint.config.typescript-block.txt) agregado al final
/**
 * @param {PackageJson} packageJson
 * @returns {string}
 */
function eslintConfigTemplate(packageJson){
    var template = fs.readFileSync(Path.join(initTemplateDir, 'eslint.config.cjs'), 'utf8').replace(/\r\n/g, '\n');
    if(!usingTypeScript(packageJson)) { return template; }
    var tsBlock = fs.readFileSync(Path.join(initTemplateDir, 'eslint.config.typescript-block.txt'), 'utf8').replace(/\r\n/g, '\n');
    var header = /^"use strict";\n\n/;
    var end = /\n\];\n$/;
    if(!header.test(template) || !end.test(template)) {
        throw new Error('qa-control: unexpected start or end in the eslint.config.cjs template');
    }
    return template
        .replace(header, '"use strict";\n\nconst tseslint = require("typescript-eslint");\n\n')
        .replace(end, ',\n' + tsBlock + '];\n');
}

// la línea "ignores" es propia de cada proyecto: las configuraciones se comparan sin ella
var eslintIgnoresLine = /^( *ignores:).*$/m;

// los .ts, .mts y .cts del proyecto (incluidos los .d.ts), sin entrar en node_modules ni .git
/**
 * @param {string} dir
 * @returns {Promise<string[]>}
 */
function typeScriptFiles(dir){
    return fs.readdir(dir, {withFileTypes:true}).then(function(entries){
        return Promise.all(entries.map(function(entry){
            var path = Path.join(dir, entry.name);
            if(entry.isDirectory()) {
                return entry.name === 'node_modules' || entry.name === '.git' ? [] : typeScriptFiles(path);
            }
            return /\.[mc]?ts$/.test(entry.name) ? [path] : [];
        }));
    }).then(function(lists){
        return [].concat.apply([], lists);
    });
}

/** @param {string} realRegex */
function softRegExp(realRegex) {
    var re=realRegex.replace(/\\/g, '\\\\')
                    .replace(/\s*(=+)\s*/g,'\\s*$1\\s*')
                    .replace(/ /g, '\\s+')
                    .replace(/\(/g, '\\(')
                    .replace(/\)/g, '\\)');
    return new RegExp(re, 'im');
}

/**
 *
 * @param {PackageJson} packageJson
 * @returns {boolean}
 */

function usingGHA(packageJson){
    var qaSection = packageJson?.['qa-control'];
    return qaSection && qaSection.gha && qaSection.gha !== 'skip' || qaSection.profile && qaSection.profile !== "minimum";
}

// workflows que solo tienen sentido si el paquete se publica en npm
var publishWorkflows = ['publish.yml'];

// claves válidas de la sección "qa-control" del package.json, además de las declaradas en "sections"
var validQaControlKeys = ['profile', 'gha', 'publish', 'multilang', 'coverage', 'sonar', 'test-appveyor', 'silenced', 'fileNameMainDoc', 'purpose'];

// claves de la sección "qa-control" que ya no se usan: se reportan y --fix las quita
var obsoleteQaControlKeys = ['package-version', 'stability', 'stage', 'ecmaVersion'];

// archivos de herramientas que ya no se usan (Travis, Code Climate, JSHint, JSLint y la configuración clásica de ESLint;
// hoy se usan GHA y el formato flat de ESLint): se reportan para no confundir y --fix los borra (según --deletes)
var obsoleteFiles = ['.codeclimate.yml', '.travis.yml', '.jshintrc', '.jslintrc', '.eslintrc.yml', 'travis-test-config.yaml'];

// recorre las líneas de un workflow y pasa por mapKey cada clave que esté directamente dentro de una
// sección "with:" (los parámetros de un workflow reutilizable). mapKey recibe la línea, el prefijo
// hasta los dos puntos inclusive y el nombre de la clave, y devuelve la línea que va en su lugar.
/**
 * @param {string} content
 * @param {(line:string, prefix:string, key:string) => string} mapKey
 * @returns {string}
 */
function mapWithKeys(content, mapKey){
    /** @type {number|null} */
    var withIndent = null;
    /** @type {number|null} */
    var keyIndent = null;
    return content.split(/\r?\n/).map(function(line){
        var withMatch = /^([ \t]*)with[ \t]*:[ \t]*$/.exec(line);
        if(withMatch) {
            withIndent = withMatch[1].length;
            keyIndent = null;
            return line;
        }
        if(withIndent === null || /^[ \t]*(#.*)?$/.test(line)) { return line; }
        var indent = /^[ \t]*/.exec(line)?.[0].length ?? 0;
        if(indent <= withIndent) {
            withIndent = null;
            return line;
        }
        // las claves son los hijos directos de "with:"; lo que está más indentado es parte de un valor
        if(keyIndent === null) { keyIndent = indent; }
        var keyMatch = /^([ \t]*([-\w]+)[ \t]*:)/.exec(line);
        if(indent !== keyIndent || !keyMatch) { return line; }
        return mapKey(line, keyMatch[1], keyMatch[2]);
    }).join('\n');
}

// las claves que se pueden sobrescribir con qa-control.gha: las de las secciones "with:" del workflow
/**
 * @param {string} content
 * @returns {string[]}
 */
function withKeysOf(content){
    /** @type {string[]} */
    var keys = [];
    mapWithKeys(content, function(line, _prefix, key){
        keys.push(key);
        return line;
    });
    return keys;
}

// aplica al contenido esperado de un workflow los valores declarados en qa-control.gha cuando es
// un objeto. Cada clave reemplaza el valor de la clave homónima de las secciones "with:", conservando
// su indentación. No se agregan claves a un workflow que no las tiene. Los strings se escriben entre
// comillas simples; los booleanos y números, sin comillas (para que el workflow reciba ese tipo).
/**
 * @param {string} content
 * @param {PackageJson} packageJson
 * @returns {string}
 */
function applyGHAOverrides(content, packageJson){
    var gha = packageJson?.['qa-control']?.gha;
    if(!gha || typeof gha !== 'object') { return content; }
    var overrides = gha;
    return mapWithKeys(content, function(line, prefix, key){
        if(!(key in overrides)) { return line; }
        var value = overrides[key];
        return prefix+' '+(typeof value === 'string' ? "'"+value.replace(/'/g, "''")+"'" : JSON.stringify(value));
    });
}

// el código fuente no se publica: lo dice package.json.private
/**
 * @param {PackageJson} packageJson
 * @returns {boolean}
 */
function isPrivate(packageJson){
    return packageJson?.private === true;
}

/**
 * @param {ProjectInfo} info
 * @param {string} fileName
 * @returns {boolean}
 */
function isIgnoredByGitignore(info, fileName){
    var gitignore = info.files['.gitignore']?.content;
    var name = normalizedPath(fileName);
    if(gitignore == null || name.startsWith('../') || Path.posix.isAbsolute(name)) { return false; }
    return ignore().add(gitignore).ignores(name);
}

/**
 * @param {string} fileName
 * @returns {string}
 */
function normalizedPath(fileName){
    return Path.posix.normalize(fileName.replace(/\\/g, '/'));
}

var SOURCE_DIRS = ['src'];

/** extensión de la fuente TypeScript según la del archivo generado; sin extensión (como lo acepta node) es .ts */
/** @type {Record<string, string[]>} */
var TYPESCRIPT_SOURCE_EXTENSIONS = {'.js':['.ts', '.tsx'], '.mjs':['.mts'], '.cjs':['.cts'], '':['.ts', '.tsx']};

/**
 * @param {string} fileName
 * @returns {string[]}
 */
function typescriptSourceNames(fileName){
    var ext = Path.posix.extname(fileName);
    if(!(ext in TYPESCRIPT_SOURCE_EXTENSIONS)) { return []; }
    var base = fileName.slice(0, fileName.length - ext.length);
    return TYPESCRIPT_SOURCE_EXTENSIONS[ext].map(function(sourceExt){ return base + sourceExt; });
}

/**
 * Las fuentes posibles de un archivo generado: primero según el outDir y el rootDir del tsconfig.json,
 * después cambiando su primera carpeta por cada una de SOURCE_DIRS. De cada una, el .ts, el .tsx y el mismo nombre.
 * @param {ProjectInfo} info
 * @param {string} fileName
 * @returns {string[]}
 */
function generatedSourceCandidates(info, fileName){
    var name = normalizedPath(fileName);
    /** @type {string[]} */
    var candidates = [];
    var tsconfig = null;
    var tsconfigContent = info.files['tsconfig.json']?.content;
    if(tsconfigContent != null){
        try {
            tsconfig = JSON.parse(tsconfigContent);
        } catch(err) {
            // si no es JSON puro (por ejemplo, con comentarios) se busca solo en SOURCE_DIRS
            tsconfig = null;
        }
    }
    var outDir = tsconfig?.compilerOptions?.outDir;
    if(typeof outDir === 'string'){
        var out = normalizedPath(outDir).replace(/\/$/, '');
        var rootDir = tsconfig.compilerOptions.rootDir;
        if(name === out || name.startsWith(out + '/')){
            candidates.push(Path.posix.join(typeof rootDir === 'string' ? rootDir : '.', name.slice(out.length)));
        }
    }
    // la primera carpeta del archivo, o el nombre entero si es una carpeta (sin extensión, como "dist")
    var slash = name.indexOf('/');
    var firstDir = slash > 0 ? name.slice(0, slash) : Path.posix.extname(name) === '' ? name : null;
    if(firstDir != null){
        SOURCE_DIRS.forEach(function(dir){ candidates.push(Path.posix.join(dir, name.slice(firstDir.length))); });
    }
    /** @type {string[]} */
    var paths = [];
    candidates.forEach(function(candidate){ paths.push(...typescriptSourceNames(candidate), candidate); });
    return paths;
}

// solo se controla la forma "node archivo" (como node, acepta el archivo sin la extensión .js)
/**
 * @param {PackageJson} packageJson
 * @returns {string|null}
 */
function startScriptFile(packageJson){
    var start = packageJson?.scripts?.start;
    var match = typeof start === 'string' ? /^node\s+([^-\s]\S*)/.exec(start.trim()) : null;
    return match ? match[1] : null;
}

/**
 * @param {PackageJson} packageJson
 * @returns {string}
 */
function mainFileName(packageJson){
    return ('main' in packageJson) ? packageJson.main : 'index.js';
}

/**
 * Los paths cuya existencia controlan las reglas: los que mencionan scripts.start, main y files, y las fuentes
 * posibles de los que son generados. loadProject levanta cuáles existen en info.existingPaths.
 * @param {ProjectInfo} info
 * @returns {string[]}
 */
function pathsToCheck(info){
    var packageJson = info.packageJson;
    /** @type {string[]} */
    var fileNames = [mainFileName(packageJson)];
    var startFile = startScriptFile(packageJson);
    if(startFile != null) { fileNames.push(startFile, startFile + '.js'); }
    if(Array.isArray(packageJson.files)) { fileNames = fileNames.concat(packageJson.files); }
    /** @type {string[]} */
    var paths = [];
    fileNames.forEach(function(fileName){
        paths.push(normalizedPath(fileName));
        if(isIgnoredByGitignore(info, fileName)) { paths = paths.concat(generatedSourceCandidates(info, fileName)); }
    });
    return paths.filter(function(path, index){ return paths.indexOf(path) === index; });
}

/**
 * Un archivo que está en el .gitignore es generado (por ejemplo, compilado): puede no existir, alcanza con que exista su fuente.
 * @param {ProjectInfo} info
 * @param {string} fileName
 * @returns {boolean}
 */
function projectFileExists(info, fileName){
    var paths = isIgnoredByGitignore(info, fileName) ? generatedSourceCandidates(info, fileName) : [normalizedPath(fileName)];
    return paths.some(function(path){ return path in info.existingPaths; });
}

// el paquete se publica en npm. Un proyecto privado igual puede publicar si lo declara con
// qa-control.publish["private-source"] (fuente cerrada, paquete publicado).
/**
 * @param {PackageJson} packageJson
 * @returns {boolean}
 */
function isPublishable(packageJson){
    if(!isPrivate(packageJson)) { return true; }
    return packageJson?.['qa-control']?.publish?.['private-source'] === true;
}

/**
 * @param {object} qaControl
 * @returns {QADefinition}
 */
module.exports = function(qaControl){
    return {
        pathsToCheck: pathsToCheck,
        fileNameMainDoc: 'LEEME.md',
        sections: { // podria llamarse 'json-sections'...
            'run-in': {
                mandatory: true,
                values: {
                    server:{},
                    both:{},
                    client:{}
                }
            },
            type: {
                mandatory:true,
                values: {
                    app: {},
                    lib: {},
                    "cmd-tool": {},
                    web: {}
                }
            }
        },
        files:{
            'README.md':{ mandatory:true },
            'LEEME.md':{ presentIf: function(pj) { return !(pj['qa-control'] && pj['qa-control'].multilang === 'no'); } },
            '.gitignore':{
                mandatory:true,
                mandatoryLines:['local-*','*-local.*']
            },
            'LICENSE':{ mandatory:true },
            'appveyor.yml':{
                presentIf: testAppVeyor,
                fixContent: appveyorTemplate
            },
            'eslint.config.cjs':{ group:'eslint-config', fixTemplate:true, presentIf: usingLintConfig,
                fixContent: function(pj) { return usingTypeScript(pj) ? eslintConfigTemplate(pj) : null; } },
            'eslint.config.mjs':{ group:'eslint-config', presentIf: usingLintConfig },
            'eslint.config.js':{ group:'eslint-config', presentIf: usingLintConfig },
            'eslint.config.ts':{ group:'eslint-config', presentIf: usingLintConfig },
            'eslint.config.mts':{ group:'eslint-config', presentIf: usingLintConfig },
            'eslint.config.cts':{ group:'eslint-config', presentIf: usingLintConfig }
        },
        cucardas:{
            'npm-version':{
                mandatory:true,
                // apunta al paquete en npmjs.org: no tiene sentido si el paquete no se publica
                check: isPublishable,
                md:'[![npm-version](https://img.shields.io/npm/v/zzz.svg)](https://npmjs.org/package/zzz)',
                imgExample:'https://raw.githubusercontent.com/codenautas/codenautas/master/img/npm-version.png',
                docDescription: ''
            },
            downloads:{
                mandatory:true,
                check: isPublishable,
                md:'[![downloads](https://img.shields.io/npm/dm/zzz.svg)](https://npmjs.org/package/zzz)',
                imgExample:'https://raw.githubusercontent.com/codenautas/codenautas/master/img/downloads.png',
                docDescription: ''
            },
            build:{
                check: (...args) => !testAppVeyor(...args),
                md:'[![build](https://github.com/xxx/yyy/actions/workflows/build-and-test.yml/badge.svg)](https://github.com/xxx/yyy/actions/workflows/build-and-test.yml)',
                imgExample:'https://raw.githubusercontent.com/codenautas/codenautas/master/img/medalla-ejemplo-linux.png',
                docDescription: 'linux/build'
            },
            linux:{
                check: testAppVeyor,
                md:'[![linux](https://github.com/xxx/yyy/actions/workflows/build-and-test.yml/badge.svg)](https://github.com/xxx/yyy/actions/workflows/build-and-test.yml)',
                imgExample:'https://raw.githubusercontent.com/codenautas/codenautas/master/img/medalla-ejemplo-linux.png',
                hideInManual: true,
            },
            windows:{
                check: testAppVeyor,
                md:'[![windows](https://ci.appveyor.com/api/projects/status/github/xxx/yyy?svg=true)](https://ci.appveyor.com/project/xxx/yyy)',
                imgExample:'https://ci.appveyor.com/api/projects/status/github/codenautas/pg-promise-strict?svg=true',
                docDescription: 'casos especiales'
            },
            coverage:{
                check: function(packageJson){
                    return packageJson?.['qa-control']?.coverage;
                },
                md:'[![coverage](https://img.shields.io/coveralls/xxx/yyy/master.svg)](https://coveralls.io/r/xxx/yyy)',
                imgExample:'https://raw.githubusercontent.com/codenautas/codenautas/master/img/coverage.png',
                docDescription: ''
            },
            sonar:{
                // sonarcloud analiza repositorios públicos: en un fuente privado no se pide
                check:function(packageJson){
                    return !isPrivate(packageJson) && packageJson?.['qa-control']?.sonar;
                },
                md:'[![sonar](https://sonarcloud.io/api/project_badges/measure?project=xxx_yyy&metric=alert_status)](https://sonarcloud.io/summary/overall?id=xxx_yyy)',
                imgExample:'https://socket.dev/api/badge/npm/package/my-package',
                docDescription: ''
            },
            'qa-control':{
                mandatory:false,
                md:'[![qa-control](https://github.com/xxx/yyy/actions/workflows/qa-control.yml/badge.svg)](https://github.com/xxx/yyy/actions/workflows/qa-control.yml)',
                docDescription: ''
            },
            security:{
                forbidden: true
            },
            'outdated-deps':{
                forbidden:true
            },
            'climate':{
                forbidden:true
            }
        },
        customs:{
            funtion_eid:{
                detect:'function eid',
                match:'function eid(id){ return document.getElementById(id); }'
            },
            var_winos:{
                detect:'var winos=',
                match:"var winOS = Path.sep==='\\\\';"
            },
            var_path:{
                detect:/var path\s*=\s*require/,
                match:/(?:var|let) Path = require\(['"](?:node:)?path['"]\);/
            }
        },
        eslint_options: {
            "env": {
              "node": false
            },
            "rules": {
              "strict": 0,
              "no-console": 1,
              "no-unused-vars": 1
            }
        },
        rules:{
            // en el CI, con los resultados de npm audit que deja el workflow; va primero para que no lo saltee
            // una regla que corta el control
            npm_audit:{
                independent:true,
                checks:[{
                    warnings:function(info){
                        if(!qaControl.inCi) { return []; }
                        var results = qaControl.readNpmAuditResults(info.projectDir);
                        if(results == null) {
                            return [{warning:'lack_of_npm_audit_results_file_1', params:[qaControl.npmAuditResultsFileName], scoring:{dependencies:1}}];
                        }
                        var warns = [];
                        if(qaControl.npmAuditLevels.indexOf(results.level) === -1) {
                            warns.push({warning:'invalid_npm_audit_level_1', params:[String(results.level)], scoring:{dependencies:1}});
                        }
                        if(results.prod == null) {
                            warns.push({warning:'npm_audit_results_not_available_in_section_1', params:['audit-prod'], scoring:{dependencies:1}});
                        }
                        if(results.all == null) {
                            warns.push({warning:'npm_audit_results_not_available_in_section_1', params:['audit-all'], scoring:{dependencies:1}});
                        }
                        if(warns.length) { return warns; }
                        if(qaControl.npmAuditExceedsLevel(results.prod, results.level)) {
                            return [{warning:'vulnerable_dependencies_1', params:[qaControl.npmAuditText(results.prod, results.all)], scoring:{dependencies:1}}];
                        }
                        return [];
                    }
                }]
            },
            exist_package_json:{
                checks:[{
                    warnings:function(info){
                        if(!info.files?.['package.json']){
                            return [{warning:'no_package_json', scoring:{fatal:1}}];
                        }
                        return [];
                    }
                }],
                couldBail:true
            },
            qa_control_section_in_package_json:{
                checks:[{
                    warnings:function(info){
                        if(!info.packageJson?.['qa-control']){
                            var warn = {warning:info.files?.['package.json']?.content?.match(/codenautas/)?
                                        'no_qa_control_section_in_codenautas_project':
                                        'no_qa_control_section_in_package_json', scoring:{fatal:1}};
                            var sectionFix = qaControl.computeQaControlSectionFix(info);
                            if(sectionFix) { qaControl.withFix(warn, sectionFix); }
                            return [warn];
                        }
                        return [];
                    }
                }],
                mustAbort:true
            },
            repository_in_package_json:{
                checks:[{
                    warnings:function(info) {
                        var warns = [];
                        if(!('repository' in info.packageJson)) {
                            // en un proyecto privado repository es opcional: si no está, no se controla
                            if(isPrivate(info.packageJson)) { return []; }
                            warns.push({warning:'lack_of_repository_section_in_package_json', scoring:{mandatories:1}});
                        } else {
                            if(! qaControl.getRepositoryUrl(info.packageJson).match(/^([-a-zA-Z0-9_.]+\/[-a-zA-Z0-9_.]+)$/)){
                                return [{warning:'repository_name_not_found', scoring:{mandatories:1}}];
                            }
                        }
                        return warns;
                    }
                }],
                couldBail:true
            },
            invalid_repository_in_package_json:{
                checks:[{
                    warnings:function(info) {
                        var warns = [];
                        // sin repository no hay nada que comparar (en un privado es válido que falte)
                        if(!('repository' in info.packageJson) && isPrivate(info.packageJson)) { return []; }
                        var repoParts = qaControl.getRepositoryUrl(info.packageJson).split('/');
                        var projName = repoParts[repoParts.length-1];
                        if(projName !== info.packageJson.name) {
                            return [{warning:'invalid_repository_section_in_package_json', scoring:{repository:1}}];
                        }
                        return warns;
                    }
                }]
            },
            mandatory_files:{
                checks:[{
                    warnings:function(info) {
                        var warns =[];
                        var files=qaControl.definition.files;
                        var reportedGroups={};
                        for(var fileName in files) {
                            if(files.hasOwnProperty(fileName)) {
                                let file = files[fileName];
                                var isMissing = file.group
                                    ? !Object.keys(files).some(function(otherName) { return files[otherName].group === file.group && info.files[otherName]; })
                                    : !info.files[fileName];
                                var groupName = file.group || fileName;
                                if(isMissing && !reportedGroups[groupName] && (file.mandatory || (file.presentIf && file.presentIf(info.packageJson)))) {
                                    reportedGroups[groupName] = true;
                                    var warn = {warning:'lack_of_mandatory_file_1', params:[fileName], scoring:{mandatories:1}};
                                    var fixContent = file.fixContent ? file.fixContent(info.packageJson) : null;
                                    if(fixContent != null) {
                                        qaControl.withFix(warn, {action:'write', path:Path.join(info.projectDir, fileName), content:fixContent});
                                    } else if(file.fixTemplate) {
                                        var templatePath = typeof file.fixTemplate === 'string'
                                            ? Path.join(__dirname, '../..', file.fixTemplate)
                                            : Path.join(__dirname, '../init-template', fileName);
                                        qaControl.withFix(warn, {action:'copy', from:templatePath, to:Path.join(info.projectDir, fileName)});
                                    }
                                    warns.push(warn);
                                }
                            }
                        }
                        return warns;
                    }
                }],
                couldBail:true
            },
            valid_values_for_qa_control_keys:{
                checks:[{
                    warnings:function(info){
                        var warns=[];
                        var qaControlSection=info.packageJson?.['qa-control'] ?? {};
                        var sections=qaControl.definition.sections;
                         /*jshint forin: false */
                        for(var sectionName in sections){
                            var sectionDef=sections[sectionName];
                            if(sectionDef.mandatory && !(sectionName in qaControlSection)){
                                warns.push({warning:'lack_of_mandatory_section_1',params:[sectionName], scoring:{mandatories:1}});
                            }else{
                                var observedValue=qaControlSection[sectionName];
                                if(sectionDef.values && !(observedValue in sectionDef.values)){
                                    warns.push({warning:'invalid_value_1_in_parameter_2_valid_values_3',params:[observedValue,sectionName,Object.keys(sectionDef.values).join(', ')], scoring:{warnings:1}});
                                }
                            }
                        }
                         /*jshint forin: true */
                        return warns;
                    }
                }],
                couldBail:true
            },
            known_qa_control_keys:{
                checks:[{
                    warnings:function(info){
                        var warns=[];
                        var qaControlSection=info.packageJson?.['qa-control'] ?? {};
                        var validKeys=Object.keys(qaControl.definition.sections).concat(validQaControlKeys);
                        var obsoleteKeys=Object.keys(qaControlSection).filter(function(key){ return obsoleteQaControlKeys.indexOf(key) !== -1; });
                        Object.keys(qaControlSection).forEach(function(key){
                            if(obsoleteKeys.indexOf(key) !== -1) {
                                warns.push({warning:'obsolete_key_1_in_qa_control', params:[key], scoring:{warnings:1}});
                            } else if(validKeys.indexOf(key) === -1) {
                                // sin fix: puede ser un error de tipeo (p.e. "silence") que tiene información
                                warns.push({warning:'unknown_key_1_in_qa_control', params:[key], scoring:{warnings:1}});
                            }
                        });
                        // un único fix quita todas las obsoletas: si cada warning reescribiera el package.json
                        // desde el original, cada uno volvería a poner las que quitaron los anteriores
                        var firstObsolete = warns.find(function(warn){ return warn.warning === 'obsolete_key_1_in_qa_control'; });
                        var removalFix = firstObsolete && qaControl.computeQaControlKeyRemovalFix(info, obsoleteKeys);
                        if(firstObsolete && removalFix) { qaControl.withFix(firstObsolete, removalFix); }
                        (qaControlSection.silenced || []).forEach(function(entry){
                            var valid = typeof entry === 'string' ||
                                Array.isArray(entry) && entry.length > 0 && entry.every(function(part){ return typeof part === 'string'; });
                            if(!valid) {
                                warns.push({warning:'invalid_entry_1_in_qa_control_silenced', params:[JSON.stringify(entry)], scoring:{warnings:1}});
                            }
                        });
                        return warns;
                    }
                }]
            },
            cant_continue:{
                checks:[{
                    warnings: function(info){
                        if (info.warningCount) {
                            return [{warning:'cant_continue', scoring:{fatal:1}}];
                        }
                        return []
                    }
                }],
                mustAbort:true
            },
            test_ci_in_scripts:{
                checks:[{
                    warnings:function(info) {
                        var warns = [];
                        if(usingGHA(info.packageJson) && !info.packageJson?.scripts?.["test-ci"]) {
                            warns.push({warning:'lack_of_test_ci_script_in_package_json', scoring:{mandatories:1}});
                        }
                        return warns;
                    }
                }],
                couldBail:true
            },
            github_repository:{
                eclipsers:['lack_of_repository_section_in_package_json', 'repository_name_not_found', 'invalid_repository_section_in_package_json'],
                checks:[{
                    warnings:function(info) {
                        if(!qaControl.repoIs) { return []; }
                        var actual = qaControl.getRepositoryUrl(info.packageJson).replace(/\.git$/, '');
                        var expected = qaControl.repoIs.replace(/\.git$/, '');
                        if(actual !== expected) {
                            return [{warning:'repository_does_not_match_1', params:[expected], scoring:{repository:1}}];
                        }
                        return [];
                    }
                }]
            },
            sonar_in_private:{
                checks:[{
                    warnings:function(info){
                        // sonarcloud analiza repositorios públicos: en un fuente privado la clave sobra
                        if(!isPrivate(info.packageJson) || !info.packageJson?.['qa-control']?.sonar) { return []; }
                        var warn = {warning:'sonar_in_private_package_json', scoring:{warnings:1}};
                        var removalFix = qaControl.computeQaControlKeyRemovalFix(info, ['sonar']);
                        if(removalFix) { qaControl.withFix(warn, removalFix); }
                        return [warn];
                    }
                }]
            },
            mandatory_lines:{
                checks:[{
                    warnings:function(info) {
                        var warns =[];
                        var files=qaControl.definition.files;
                        for(let fileName in files) {
                            var file=files[fileName];
                            if(file.mandatoryLines) {
                                let fileContent = info.files[fileName].content;
                                file.mandatoryLines.forEach(function(mandatoryLine) {
                                   // agrego '\n' antes para no utilizar expresiones regulares
                                   if(fileContent.indexOf('\n'+mandatoryLine)===-1) {
                                       warns.push({warning:'lack_of_mandatory_line_1_in_file_2',
                                                   params:[mandatoryLine, fileName],
                                                   scoring:{mandatories:1}});
                                   }
                                });
                            }
                        }
                        return warns;
                    }
                }]
            },
            no_multilang_section_in_1:{
                checks:[{
                    warnings:function(info){
                        if(info.packageJson['qa-control'] && info.packageJson['qa-control'].multilang === 'no') { return []; }
                        if(!info.files[qaControl.mainDoc(info.packageJson)].content.match(/<!--multilang v[0-9]+\s+(.+)(-->)/)) {
                            return [{
                                warning:'no_multilang_section_in_1',
                                params:[qaControl.mainDoc(info.packageJson)],
                                scoring:{multilang:1}
                            }];
                        }
                        return [];
                    }
                }]
            },
            cucardas:{
                eclipsers:['invalid_repository_section_in_package_json', 'lack_of_repository_section_in_package_json'],
                checks:[{
                    /* eslint-disable-next-line complexity*/
                    warnings:function(info){
                        if(info.packageJson['qa-control'] && info.packageJson['qa-control'].multilang === 'no') { return []; }
                        var warns=[];
                        var readme=info.files[qaControl.mainDoc(info.packageJson)].content;
                        if(readme.indexOf(qaControl.cucaMarker) === -1) {
                            warns.push({warning:'lack_of_cucarda_marker_in_readme'});
                        }
                        var cucardas=qaControl.definition.cucardas;
                         /*jshint forin: false */
                        for(var nombreCucarda in cucardas) {
                            var cucarda = cucardas[nombreCucarda];
                            try{
                                var cucaID = cucarda.forbidden ? '!['+nombreCucarda+']' : '!['+/!\[([-a-z]+)]/.exec(cucarda.md)[1]+']';
                            }catch(err){
                                console.log('######################################', cucarda, err)
                            }
                            var cucaStr = cucarda.md ? qaControl.expandCucarda(cucarda.md, info.packageJson) : '';
                            if(cucarda.forbidden) {
                                if(readme.indexOf(cucaID) !== -1) {
                                    warns.push({warning:'forbidden_cucarda_1', params:[nombreCucarda], scoring:{cucardas:1}});
                                }
                            } else if(readme.indexOf(cucaID) === -1) {
                                // si pertenece al bloque canónico se exige, aunque no sea mandatory
                                if(qaControl.cucardaBelongs(cucarda, info.packageJson)) {
                                    warns.push({warning:'lack_of_mandatory_cucarda_1', params:[nombreCucarda], scoring:{cucardas:1}});
                                }
                            } else {
                                if('check' in cucarda && ! cucarda.check(info.packageJson)) {
                                    warns.push({warning:'wrong_format_in_cucarda_1', params:[nombreCucarda], scoring:{cucardas:1}});
                                }
                                if(readme.indexOf(cucaStr) === -1) {
                                    // si tengo cucarda mal formada, devuelvo warning aunque no sea obligatoria
                                    // porque existió la intención de definirla
                                    warns.push({warning:'wrong_format_in_cucarda_1', params:[nombreCucarda], scoring:{cucardas:1}});
                                }
                            }
                        }
                         /*jshint forin: true */
                        // invariante con --fix: si el fix cambiaría el bloque y ningún warning granular lo reflejó
                        // (orden, líneas sobrantes, espacios), avisar igual de que hay algo para corregir
                        var cucardasFix = qaControl.computeCucardasFix(info);
                        if(warns.length === 0 && cucardasFix) {
                            warns.push({warning:'cucardas_block_differs', scoring:{cucardas:1}});
                        }
                        // el fix es uno solo para todo el bloque de cucardas: se adjunta al primer warning
                        // para que applyFixes lo escriba una única vez
                        if(cucardasFix && warns.length) {
                            qaControl.withFix(warns[0], {
                                action:'write',
                                path: Path.join(info.projectDir, cucardasFix.mainDocName),
                                content: cucardasFix.fixedContent,
                                updateFile: cucardasFix.mainDocName
                            });
                        }
                        if((warns.length && !qaControl.fixMode) || qaControl.cucardas_always) {
                            fs.writeFile(Path.normalize(info.projectDir+'/cucardas.log'), qaControl.generateCucardas(cucardas, info.packageJson));
                        }
                        return warns;
                    }
                }]
            },
            qa_control_local_md:{
                checks:[{
                    warnings:function(info){
                        // acá solo importan las dependencias, no la grilla de resultados
                        var generated = qaControl.generateQaControlLocalMd(info, []);
                        if(generated.lackOfNodeModules) {
                            return [{warning:'lack_of_node_modules', scoring:{dependencies:1}}];
                        }
                        return generated.notInstalled.map(function(name){
                            return {warning:'dependency_1_not_installed', params:[name], scoring:{dependencies:1}};
                        });
                    }
                }]
            },
            customs:{
                checks:[{
                    warnings:function(info) {
                        var warns=[];
                        var customs = qaControl.definition.customs;
                        function makeCheck(strOrRegexp, isMatchFunc) {
                            var checker;
                            if(!strOrRegexp){
                                checker=function() { return false; };
                            }else if(strOrRegexp instanceof RegExp) {
                                checker=function(str) {
                                    return strOrRegexp.test(str);
                                };
                            } else {
                                checker=function(str) {
                                    if(isMatchFunc) {
                                        return str.indexOf(strOrRegexp) !== -1;
                                    } else {
                                        return softRegExp(strOrRegexp).test(str);
                                    }
                                };
                            }
                            return checker;
                        }
                        for(var file in info.files) {
                            if(file.match(/(.js)$/)) {
                                for(var customeName in customs) {
                                    if(customs.hasOwnProperty(customeName)) {
                                        var content = info.files[file].content;
                                        var custom = customs[customeName];
                                        var detect = makeCheck(custom.detect);
                                        var match = makeCheck(custom.match, true);
                                        //console.log(file, " detect:", detect(content), " match: ", match(content))
                                        if(detect(content) && ! match(content)) {
                                            warns.push({warning:'file_1_does_not_match_custom_2', params:[file,customeName], scoring:{conventions:1}});
                                        }
                                    }
                                }
                            }
                        }
                        return warns;
                    }
                }]
            },
            start_script:{
                checks:[{
                    warnings:function(info) {
                        var fileName = startScriptFile(info.packageJson);
                        if(fileName == null) { return []; }
                        if(projectFileExists(info, fileName) || projectFileExists(info, fileName + '.js')) { return []; }
                        var warning = isIgnoredByGitignore(info, fileName) ? 'start_script_file_1_without_source' : 'start_script_file_1_not_found';
                        return [{warning:warning, params:[fileName], scoring:{conventions:1}}];
                    }
                }]
            },
            main_file_exists:{
                checks:[{
                    warnings:function(info) {
                        var mainName = mainFileName(info.packageJson);
                        if(projectFileExists(info, mainName)) { return []; }
                        return [{warning:'packagejson_main_file_1_does_not_exists', params:[mainName], scoring:{warning:1}}];
                    }
                }]
            },
            normal_promises:{
                checks:[{
                    warnings:function(info){
                        var warns = [];
                        for(var file in info.files) {
                            if(file.match(/(.js)$/)) {
                                var content = info.files[file].content;
                                if(content.match(/require\(["'](promise|q|rsvp|es6promise)['"]\)/m)) {
                                    warns.push({warning:'using_normal_promise_in_file_1', params:[file], scoring:{conventions:1}});
                                }
                            }
                        }
                        return warns;
                    }
                }]
            },
            // los .ts se analizan con typescript-eslint cargado desde el eslint.config.* del proyecto, así
            // qa-control y "npx eslint" analizan lo mismo. typescript-eslint necesita la API de TypeScript 6:
            // con TypeScript 7 el proyecto usa los alias de "running side by side with TypeScript 6.0"
            // (https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)
            typescript_eslint:{
                checks:[{
                    warnings:function(info){
                        if(!usingLintConfig(info.packageJson) || !usingTypeScript(info.packageJson)) { return []; }
                        var warns = [];
                        // los cambios al package.json se calculan juntos: cada warning lleva el fix completo
                        var changedSections = {};
                        var devDependencies = Object.assign({}, info.packageJson.devDependencies);
                        if(!('typescript-eslint' in devDependencies)) {
                            devDependencies['typescript-eslint'] = qaControlDevDependency('typescript-eslint');
                            changedSections.devDependencies = devDependencies;
                            warns.push({warning:'lack_of_typescript_eslint_in_dev_dependencies', scoring:{dependencies:1}});
                        }
                        var sectionName = info.packageJson.devDependencies?.typescript ? 'devDependencies' : 'dependencies';
                        var section = changedSections[sectionName] || Object.assign({}, info.packageJson[sectionName]);
                        var typescriptRange = semver.validRange(section.typescript);
                        if(typescriptRange && semver.minVersion(typescriptRange).major >= 7) {
                            section['@typescript/native'] = 'npm:typescript@' + section.typescript;
                            section.typescript = qaControlDevDependency('typescript');
                            changedSections[sectionName] = section;
                            warns.push({warning:'typescript_7_without_typescript6_alias', scoring:{dependencies:1}});
                        }
                        if(warns.length) {
                            var packageFix = qaControl.packageJsonFix(info, Object.assign({}, info.packageJson, changedSections));
                            warns.forEach(function(warn){ qaControl.withFix(warn, packageFix); });
                        }
                        var projectDir = Path.resolve(info.projectDir);
                        var eslint = new esl.ESLint({ cwd: projectDir });
                        // ESLint da por ignorado tanto lo que excluyen los "ignores" como lo que ninguna configuración
                        // cubre. Esta instancia cubre todos los .ts: lo que da por ignorado es por los "ignores".
                        var eslintCoveringTs = new esl.ESLint({ cwd: projectDir, overrideConfig: {files:['**/*.ts', '**/*.mts', '**/*.cts']} });
                        return typeScriptFiles(projectDir).then(function(files){
                            return files.reduce(function(chain, file){
                                return chain.then(function(uncovered){
                                    if(uncovered) { return uncovered; }
                                    return eslintCoveringTs.isPathIgnored(file).then(function(ignored){
                                        if(ignored) { return null; }
                                        return eslint.calculateConfigForFile(file).then(function(config){
                                            return config ? null : file;
                                        });
                                    });
                                });
                            }, Promise.resolve(/** @type {string|null} */ (null)));
                        }).then(function(uncovered){
                            if(!uncovered) { return warns; }
                            var warn = {warning:'eslint_does_not_analyze_ts_file_1', params:[Path.relative(projectDir, uncovered).replace(/\\/g, '/')], scoring:{eslint:1}};
                            // se repara solo si la configuración es la del template (salvo los "ignores")
                            var configName = Object.keys(qaControl.definition.files).find(function(name){
                                return qaControl.definition.files[name].group === 'eslint-config' && info.files[name];
                            });
                            var content = configName && info.files[configName].content;
                            var jsTemplate = eslintConfigTemplate({});
                            if(content != null && qaControl.fixEOL(content.replace(eslintIgnoresLine, '$1')) === qaControl.fixEOL(jsTemplate.replace(eslintIgnoresLine, '$1'))) {
                                var ignoresLine = content.match(eslintIgnoresLine)[0];
                                qaControl.withFix(warn, {action:'write', path:Path.join(projectDir, configName),
                                    content:eslintConfigTemplate(info.packageJson).replace(eslintIgnoresLine, function(){ return ignoresLine; })});
                            }
                            warns.push(warn);
                            return warns;
                        }, function(err){
                            // la configuración no se pudo cargar: lo informa la regla eslint (eslint_could_not_run)
                            if(qaControl.verbose){
                                console.log('ESLINT could not check the TypeScript files:');
                                console.log(err.stack);
                            }
                            return warns;
                        });
                    }
                }]
            },
            eslint:{
                eclipsers:['packagejson_main_file_1_does_not_exists'],
                checks:[{
                    warnings:function(info){
                        if(info.packageJson['qa-control'] && info.packageJson['qa-control'].profile === 'minimum') { return []; }
                        var jsFiles = Object.keys(info.files).filter(function(file) { return file.match(/(.js)$/); });
                        if(!jsFiles.length) { return []; }
                        var eslint = new esl.ESLint({ cwd: Path.resolve(info.projectDir) });
                        return eslint.lintFiles([Path.resolve(info.projectDir)]).then(function(results) {
                            var warns = [];
                            results.forEach(function(result) {
                                if(result.errorCount || result.warningCount) {
                                    var file = Path.relative(info.projectDir, result.filePath).replace(/\\/g, '/');
                                    if(qaControl.verbose){
                                        console.log('ESLINT '+result.messages.length+' finding in "'+file+'":');
                                        console.log(result.messages);
                                    }
                                    // separados para poder silenciar los warnings sin dejar de reportar los errores
                                    var warning = result.errorCount ? 'eslint_errors_in_file_1' : 'eslint_warnings_in_file_1';
                                    warns.push({warning:warning, params:[file], scoring:{eslint:1}});
                                }
                            });
                            return warns;
                        }).catch(function(err) {
                            if(qaControl.verbose){
                                console.log('ESLINT could not run:');
                                console.log(err.stack);
                            }
                            // un módulo que la configuración usa y no está instalado (require o import)
                            var lackOfModule = /^(MODULE_NOT_FOUND|ERR_MODULE_NOT_FOUND)$/.test(err && err.code) && /Cannot find (?:module|package) '([^']+)'/.exec(err.message);
                            if(lackOfModule) {
                                return [{warning:'eslint_could_not_run_lack_of_module_1', params:[lackOfModule[1]], scoring:{eslint:1}}];
                            }
                            return [{warning:'eslint_could_not_run', scoring:{eslint:1}}];
                        });
                    }
                }]
            },
            multilang:{
                checks:[{
                    warnings:function(info) {
                        if(info.packageJson['qa-control'] && info.packageJson['qa-control'].multilang === 'no') { return []; }
                        var warns = [];
                        var defReadme = qaControl.mainDoc(info.packageJson);
                        var content = info.files[defReadme].content;
                        var obtainedLangs = multilang.obtainLangs(content);
                        /*jshint forin: false */
                        for(var lang in obtainedLangs.langs) {
                            var file=obtainedLangs.langs[lang].fileName;
                            if(file !== defReadme) {
                                var mlContent = multilang.changeNamedDoc(file, content, lang);
                                var warning = 'readme_multilang_not_sincronized_with_file_1';
                                var fixPath = Path.join(info.projectDir, file);
                                if (!qaControl.compareContent(info.files[file].content, mlContent, warning)) {
                                    warns.push(qaControl.withFix({warning, params:[file], scoring:{multilang:1}},
                                                {action:'write', path:fixPath, content:mlContent, updateFile:file}));
                                }
                            }
                        }
                        /*jshint forin: true */
                        return warns;
                    }
                }]
            },
            dependencies:{
                checks:[{
                    warnings:qaControl.checkDepVerNumberFormat
                }]
            },
            use_strict:{
                checks:[{
                    warnings:function(info){
                        var warns = [];
                        function hasColonOutsideQuotes(line) {
                            return line.replace(/([\'"])(.*?)\1/g,'').match(/:/);
                        }
                        for(var file in info.files) {
                            if(file.match(/(.js)$/)) {
                                var content = info.files[file].content;
                                if(content === undefined) { continue; }
                                var lines = content.split(/\r?\n/);
                                var prevLine = null;
                                for(var l=0; l<lines.length; ++l) {
                                    var line = lines[l];
                                    var trimLine = line.replace(/^(\s+)/,'');
                                    //console.log("line:"+l, '['+line+']', "trimmed", '['+trimLine+']', "prev", '['+prevLine+']');
                                    if(trimLine.length>0
                                        && trimLine[0].match(/['"]/)
                                        && prevLine
                                        && prevLine.match(/{\s?$/)
                                        //&& ! line.match(/["'].*["']\s*:/)
                                        && ! hasColonOutsideQuotes(trimLine)
                                      )
                                    {
                                        if(! trimLine.match(/"use strict";/)) {
                                            if(qaControl.verbose){
                                                console.log('['+file+']');
                                                console.log('  '+(l-1)+':"'+prevLine+'"');
                                                console.log('  '+(l)+':"'+line+'"');
                                            }
                                            warns.push({warning:'wrong_use_strict_spelling_in_file_1', params:[file], scoring:{conventions:1}});
                                        }
                                    }
                                    prevLine = line;
                                }
                            }
                        }
                        return warns;
                    }
                }]
            },
            files_in_package_json:{
                checks:[{
                    warnings:function(info) {
                        var warns = [];
                        if(!('files' in info.packageJson)) {
                            warns.push({warning:'lack_of_files_section_in_package_json', scoring:{mandatories:1}});
                        } else {
                            var detail=[];
                            //console.log("info.files", Object.keys(info.files));
                            //console.log("files", info.packageJson.files.join(" "));
                            var qaFiles=qaControl.definition.files;
                            for(var fileName in info.packageJson.files) {
                                var file = info.packageJson.files[fileName];
                                if(file==='package.json') { detail.push('"'+file+'" is always included by npm'); }
                                if(file.match(/^(\.)/)) { warns.push({warning:'dot_file_1_in_files_section', params:[file], scoring:{mandatories:1}}); }
                                if(file in qaFiles) {
                                    detail.push('"'+file+'" cannot be in files section');
                                } else if(isIgnoredByGitignore(info, file)) {
                                    if(!projectFileExists(info, file)) { detail.push('"'+file+'" is generated and its source does not exist'); }
                                } else {
                                    var kind = info.existingPaths[normalizedPath(file)];
                                    if(kind == null) {
                                        detail.push('"'+file+'" does not exists');
                                    } else if(kind !== 'directory' && !(file in info.files)) {
                                        detail.push('"'+file+'" should exist');
                                    }
                                }
                            }
                            if(detail.length) {
                                warns.push({warning:'invalid_files_section_in_package_json', scoring:{mandatories:1}});
                                if(qaControl.verbose) {
                                    console.log("Invalid files:");
                                    console.log("\t"+detail.join("\n\t"));
                                }
                            }
                        }
                        return warns;
                    }
                }]
            },
            lint_sections_in_package_json:{
                checks:[{
                    warnings:function(info) {
                        var warns = [];
                        if('eslintConfig' in info.packageJson) {
                            warns.push({warning:'unexpected_eslintconfig_section_in_package_json', scoring:{conventions:1}});
                        }
                        return warns;
                    }
                }]
            },
            non_recomended_dependencies:{
                checks:[{
                    warnings:function(info) {
                        var warns = [];
                        var nonRecomended = ['best-promise', 'jslint', 'lodash', 'promise-plus'];
                        var dependencies = info.packageJson.dependencies;
                        var devDependencies = info.packageJson.devDependencies;
                        if(dependencies) {
                            nonRecomended.forEach(function(badDep) {
                                if(badDep in (dependencies||{}) || (devDependencies && badDep in devDependencies)) {
                                    warns.push({warning:'non_recomended_dependency_1_in_package_json', params:[badDep], scoring:{dependencies:1}});
                                }
                            });
                        }
                        return warns;
                    }
                }]
            },
            obsolete_files:{
                checks:[{
                    warnings:function(info) {
                        return obsoleteFiles.filter(function(fileName) {
                            return info.files[fileName];
                        }).map(function(fileName) {
                            return qaControl.withFix({warning:'obsolete_file_1', params:[fileName], scoring:{conventions:1}},
                                     {action:'delete', path:Path.join(info.projectDir, fileName)});
                        });
                    }
                }]
            },
            qa_control_dev_dependency:{
                checks:[{
                    warnings:function(info) {
                        var warns = [];
                        if (!usingGHA(info.packageJson)) { return warns; }
                        var devDependencies = info.packageJson.devDependencies || {};
                        if(!('qa-control' in devDependencies)) {
                            warns.push({warning:'lack_of_qa_control_in_dev_dependencies', scoring:{dependencies:1}});
                            return warns;
                        }
                        var actualVersion = devDependencies['qa-control'];
                        var toolPkgPath = Path.join(__dirname, '../../package.json');
                        var toolVersion;
                        try {
                            toolVersion = fs.readJsonSync(toolPkgPath).version;
                        } catch(e) {
                            try {
                                /* eslint-disable-next-line global-require */
                                toolVersion = require('../../package.json').version;
                            } catch(e2) { toolVersion = null; }
                        }
                        if(!toolVersion) { return warns; }
                        var expectedCaret = '^' + toolVersion;
                        if(actualVersion !== expectedCaret && actualVersion !== toolVersion && actualVersion !== '~' + toolVersion) {
                            warns.push({warning:'qa_control_version_mismatch_in_dev_dependencies_1_expected_2', params:[actualVersion, expectedCaret], scoring:{dependencies:1}});
                        }
                        return warns;
                    }
                }]
            },
            workflows:{
                checks:[{
                    warnings:function(info) {
                        if (!usingGHA(info.packageJson)) { return []; }
                        var qaWorkflowsDir = Path.join(__dirname, '../../.github/workflows');
                        var projWorkflowsDir = Path.join(info.projectDir, '.github/workflows');
                        var publishable = isPublishable(info.packageJson);
                        return fs.readdir(qaWorkflowsDir).then(function(qaFiles) {
                            var expectedChecks = Promise.all(qaFiles.map(function(fileName) {
                                // si el paquete no se publica, los workflows de publicación no van
                                if(!publishable && publishWorkflows.indexOf(fileName) !== -1) {
                                    var forbiddenPath = Path.join(projWorkflowsDir, fileName);
                                    return fs.pathExists(forbiddenPath).then(function(exists) {
                                        if(!exists) { return []; }
                                        return [qaControl.withFix({warning:'forbidden_workflow_file_1_in_non_publishable', params:[fileName], scoring:{workflows:1}},
                                                 {action:'delete', path:forbiddenPath})];
                                    });
                                }
                                return fs.readFile(Path.join(qaWorkflowsDir, fileName), 'utf8').then(function(qaTemplate) {
                                    // el esperado es el template con los valores propios del proyecto (qa-control.gha)
                                    var qaContent = applyGHAOverrides(qaTemplate, info.packageJson);
                                    return fs.readFile(Path.join(projWorkflowsDir, fileName), 'utf8').then(function(projContent) {
                                        var fixPath = Path.join(projWorkflowsDir, fileName);
                                        if(!qaControl.compareContent(projContent, qaContent, 'workflow_file_1_differs', fileName)) {
                                            return [qaControl.withFix({warning:'workflow_file_1_differs', params:[fileName], scoring:{workflows:1}},
                                                     {action:'write', path:fixPath, content:qaContent})];
                                        }
                                        return [];
                                    }).catch(function(err) {
                                        if(err.code === 'ENOENT') {
                                            return [qaControl.withFix({warning:'lack_of_workflow_file_1', params:[fileName], scoring:{workflows:1}},
                                                     {action:'write', path:Path.join(projWorkflowsDir, fileName), content:qaContent})];
                                        }
                                        throw err;
                                    });
                                });
                            }));
                            // sobra cualquier workflow que no venga de qa-control (GitHub solo lee los archivos de la carpeta)
                            var unexpectedChecks = fs.readdir(projWorkflowsDir, {withFileTypes:true}).catch(function(err) {
                                if(err.code === 'ENOENT') { return []; }
                                throw err;
                            }).then(function(/** @type {import('fs').Dirent[]} */ entries) {
                                return entries.filter(function(entry) {
                                    return entry.isFile() && qaFiles.indexOf(entry.name) === -1;
                                }).map(function(entry) {
                                    return qaControl.withFix({warning:'unexpected_workflow_file_1', params:[entry.name], scoring:{workflows:1}},
                                             {action:'delete', path:Path.join(projWorkflowsDir, entry.name)});
                                });
                            });
                            // qa-control.gha solo puede sobrescribir claves de las secciones "with:" de los workflows
                            var gha = info.packageJson['qa-control']?.gha;
                            var ghaKeysCheck = !gha || typeof gha !== 'object' ? Promise.resolve([]) : Promise.all(qaFiles.map(function(fileName) {
                                return fs.readFile(Path.join(qaWorkflowsDir, fileName), 'utf8').then(withKeysOf);
                            })).then(function(/** @type {string[][]} */ keysByFile) {
                                var withKeys = keysByFile.reduce(function(acc, keys) { return acc.concat(keys); }, []);
                                return Object.keys(gha).filter(function(key) { return withKeys.indexOf(key) === -1; }).map(function(key) {
                                    return {warning:'unknown_key_1_in_qa_control_gha', params:[key], scoring:{workflows:1}};
                                });
                            });
                            return Promise.all([expectedChecks, unexpectedChecks, ghaKeysCheck]).then(function(parts) {
                                return parts[0].concat([parts[1], parts[2]]);
                            });
                        }).then(function(results) {
                            return results.reduce(function(acc, arr) { return acc.concat(arr); }, []);
                        }).catch(function(err) {
                            if(err.code === 'ENOENT') { return []; }
                            throw err;
                        });
                    }
                }]
            },
            appveyor:{
                checks:[{
                    warnings:function(info) {
                        var appveyorFile = info.files['appveyor.yml'];
                        if(!appveyorFile || appveyorFile.content === undefined) { return []; }
                        var projAppveyorPath = Path.join(info.projectDir, 'appveyor.yml');
                        var obtained = appveyorFile.content;
                        var expected = appveyorTemplate(info.packageJson);
                        if(qaControl.compareContent(removeCustomBlocks(obtained), expected, 'appveyor_yml_differs', 'appveyor.yml')) {
                            return [];
                        }
                        var warn = {warning:'appveyor_yml_differs', scoring:{conventions:1}};
                        // con bloques "# custom:" no se sabe dónde reubicarlos, por ahora no se corrige
                        var hasCustomBlocks = obtained.split(/\r?\n/).some(function(line) { return customMarker.test(line); });
                        return [hasCustomBlocks ? warn : qaControl.withFix(warn, {action:'write', path:projAppveyorPath, content:expected})];
                    }
                }]
            }
        }
    };
};
