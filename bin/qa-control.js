"use strict";

// CMD-TOOL
var qaControl = {};

var fs = require('fs-extra');
var Path = require('path');
var os = require('os');
var readline = require('readline');
var stripBom = require('strip-bom-string');
var yaml = require('js-yaml');
var semver = require("semver");
var bestGlobals = require("best-globals");

// lodash replacements (para best-globals?)
function forEach(obj, func) {
    for(var key in obj) { if(obj[key]) { func(obj[key], key, obj); } }
}
// fin lodash replacements

qaControl.msgs={
    en:{
        deprecated_version: 'the version is too old',
        invalid_value_1_in_parameter_2_valid_values_3: 'invalid value "$1" for parameter "$2" in the qa-control section. Valid values: $3',
        lack_of_mandatory_file_1: 'lack of mandatory file "$1"',
        no_qa_control_section_in_codenautas_project: 'lack of "qa-control" section in package.json and it looks like a codenautas project',
        no_multilang_section_in_1: 'lack of multilang section in file $1',
        no_package_json: 'lack of package.json file',
        no_qa_control_section_in_package_json: 'lack of qa-control section in package.json',
        lack_of_cucarda_marker_in_readme: 'lack of "cucardas" section in README.md',
        lack_of_mandatory_cucarda_1: 'lack of mandatory cucarda $1',
        wrong_format_in_cucarda_1: 'the cucarda "$1" has a wrong format',
        forbidden_cucarda_1: 'the cucarda "$1" must not be used in README.md',
        cucardas_block_differs: 'the cucardas block differs from the expected one (order, extra lines or format)',
        lack_of_node_modules: 'lack of node_modules: the dependencies are not installed',
        dependency_1_not_installed: 'the dependency "$1" is not installed in node_modules',
        vulnerable_dependencies_1: 'vulnerable dependencies: $1',
        lack_of_npm_audit_results_file_1: 'lack of the npm audit results file "$1"',
        invalid_npm_audit_level_1: 'invalid npm audit level "$1"',
        npm_audit_results_not_available_in_section_1: 'there are no npm audit results in the section "$1"',
        lack_of_mandatory_line_1_in_file_2: 'lack of mandatory line $1 in file $2',
        file_1_does_not_match_custom_2: '$1 does not match the custom $2',
        using_normal_promise_in_file_1: 'normal Promise(s) used in "$1"',
        packagejson_main_file_1_does_not_exists: 'the "main" file ($1) declared in package.json does not exist',
        eslint_errors_in_file_1: 'the file "$1" has ESLint errors',
        eslint_warnings_in_file_1: 'the file "$1" has ESLint warnings',
        readme_multilang_not_sincronized_with_file_1: 'README.md is not synchronized with "$1" for multilang',
        lack_of_repository_section_in_package_json: 'lack of "repository" section in package.json',
        invalid_repository_section_in_package_json: 'the "repository" section in package.json is invalid',
        repository_does_not_match_1: 'the repository does not match the expected "$1"',
        invalid_dependency_version_number_format_in_dep_1: 'wrong version number format in "$1"',
        wrong_use_strict_spelling_in_file_1: '"use strict" is misspelled in "$1"',
        lack_of_files_section_in_package_json: 'lack of "files" section in package.json',
        invalid_files_section_in_package_json: 'the "files" section in package.json is invalid',
        dot_file_1_in_files_section: 'the file "$1" in the "files" section of package.json is a .dot file',
        unexpected_eslintconfig_section_in_package_json: 'the eslintConfig section must not be in package.json',
        incorrect_ecmascript_versions_in_package_json: 'the ECMAScript versions used in package.json are incorrect',
        non_recomended_dependency_1_in_package_json: 'non recommended dependency "$1" in package.json',
        lack_of_workflow_file_1: 'lack of workflow file "$1"',
        workflow_file_1_differs: 'the workflow file "$1" differs from the qa-control template',
        appveyor_yml_differs: 'the appveyor.yml file differs from the qa-control template',
        cant_continue: 'cannot continue checking until the previous issues are fixed',
        lack_of_mandatory_section_1: 'lack of mandatory section "$1" in qa-control section of package.json',
        repository_name_not_found: 'packageJson.repository must be in format /{[-a-zA-Z0-9_.]+}\/[-a-zA-Z0-9_.]+/',
        lack_of_qa_control_in_dev_dependencies: 'qa-control must be in devDependencies',
        qa_control_version_mismatch_in_dev_dependencies_1_expected_2: 'qa-control version in devDependencies is "$1" but expected "$2"',
        lack_of_test_ci_script_in_package_json: 'lack of test-ci script in package.json',
        eslint_could_not_run: 'could not run ESLint, check the configuration file extension',
        eslint_could_not_run_lack_of_module_1: 'could not run ESLint: the module "$1" used by the configuration is not installed (lack of npm install?)',
        eslint_does_not_analyze_ts_file_1: 'the ESLint configuration does not analyze the TypeScript file "$1"',
        lack_of_typescript_eslint_in_dev_dependencies: 'typescript-eslint must be in devDependencies to analyze the TypeScript files',
        typescript_7_without_typescript6_alias: 'typescript-eslint needs TypeScript 6: "typescript" must be the alias to @typescript/typescript6 and TypeScript 7 goes in "@typescript/native"',
        sonar_in_private_package_json: '"qa-control.sonar" does not apply in a private project',
        forbidden_workflow_file_1_in_non_publishable: 'the project is not published: workflow "$1" does not apply',
        unexpected_workflow_file_1: 'the workflow "$1" is not one of the qa-control workflows',
        obsolete_file_1: 'the file "$1" belongs to a tool that is no longer used',
        start_script_file_1_not_found: 'the file "$1" of the start script does not exist',
        start_script_file_1_without_source: 'the file "$1" of the start script is generated (it is in the .gitignore) and its source was not found',
        obsolete_key_1_in_qa_control: 'the key "$1" in the qa-control section of package.json is obsolete',
        unknown_key_1_in_qa_control: 'unknown key "$1" in the qa-control section of package.json',
        unknown_key_1_in_qa_control_gha: 'the key "$1" of qa-control.gha is not a "with:" parameter of any workflow',
        invalid_entry_1_in_qa_control_silenced: 'invalid entry $1 in qa-control.silenced (must be a warning code or an array [code, params...])',
        bailing_could_be_more: '--bail(ing)! There could be more issues'
    },
    es:{
        deprecated_version: 'la version es demasiado vieja',
        invalid_value_1_in_parameter_2_valid_values_3: 'valor invalido "$1" para el parametro "$2" en la sección qa-control. Valores válidos: $3',
        lack_of_mandatory_file_1: 'falta el archivo obligatorio "$1"',
        //lack_of_mandatory_parameter_1: 'falta el parámetro obligatorio "$1"',
        lack_of_mandatory_section_1: 'falta la sección obligatoria "$1" en la sección qa-control',
        no_qa_control_section_in_codenautas_project: 'falta la sección "qa-control" en package.json y aparenta ser un proyecto codenautas',
        no_multilang_section_in_1: 'falta la sección multilang en el archivo $1',
        no_package_json: 'falta el archivo package.json',
        no_qa_control_section_in_package_json: 'falta la sección qa-control en package.json',
        //unparseable_package_json: 'existe package.json pero no puede parsearse',
        lack_of_cucarda_marker_in_readme:'falta la sección "cucardas" en README.md',
        lack_of_mandatory_cucarda_1: 'falta la cucarda oblicatoria $1',
        wrong_format_in_cucarda_1: 'la cucarda "$1" tiene formato incorrecto',
        forbidden_cucarda_1: 'la cucarda "$1" no debe usarse en README.md',
        cucardas_block_differs: 'el bloque de cucardas difiere del esperado (orden, líneas sobrantes o formato)',
        lack_of_node_modules: 'falta node_modules: las dependencias no están instaladas',
        dependency_1_not_installed: 'la dependencia "$1" no está instalada en node_modules',
        vulnerable_dependencies_1: 'dependencias vulnerables: $1',
        lack_of_npm_audit_results_file_1: 'falta el archivo de resultados de npm audit "$1"',
        invalid_npm_audit_level_1: 'nivel de npm audit inválido "$1"',
        npm_audit_results_not_available_in_section_1: 'no hay resultados de npm audit en la sección "$1"',
        lack_of_mandatory_line_1_in_file_2: 'falta la linea obligatoria $1 en el archivo $2',
        file_1_does_not_match_custom_2: '$1 no respeta la custombre $2',
        repository_name_not_found: 'packageJson.repository no tiene el formato /{[-a-zA-Z0-9_.]+}\/[-a-zA-Z0-9_.]+/',
        using_normal_promise_in_file_1: 'se han usado Promise(s) normales en "$1"',
        packagejson_main_file_1_does_not_exists: 'no existe el archivo "main" ($1) declarado en package.json',
        eslint_errors_in_file_1: 'el archivo "$1" tiene errores de ESLint',
        eslint_warnings_in_file_1: 'el archivo "$1" tiene warnings de ESLint',
        eslint_could_not_run: 'no se pudo correr ESLint, verifique la extensión del archivo de configuración',
        eslint_could_not_run_lack_of_module_1: 'no se pudo correr ESLint: no está instalado el módulo "$1" que usa la configuración (¿falta npm install?)',
        eslint_does_not_analyze_ts_file_1: 'la configuración de ESLint no analiza el archivo TypeScript "$1"',
        lack_of_typescript_eslint_in_dev_dependencies: 'falta typescript-eslint en devDependencies para analizar los archivos TypeScript',
        typescript_7_without_typescript6_alias: 'typescript-eslint necesita TypeScript 6: "typescript" debe ser el alias a @typescript/typescript6 y TypeScript 7 va en "@typescript/native"',
        readme_multilang_not_sincronized_with_file_1: 'README.md no esta sincronizado con "$1" para multilang',
        lack_of_repository_section_in_package_json: 'Falta la sección "repository" en package.json',
        invalid_repository_section_in_package_json: 'La sección "repository" en package.json es inválida',
        repository_does_not_match_1: 'el repositorio no coincide con el esperado "$1"',
        invalid_dependency_version_number_format_in_dep_1: 'El formato del numero de version es incorrecto en "$1"',
        wrong_use_strict_spelling_in_file_1: '"use strict" está mal escrito en "$1"',
        lack_of_files_section_in_package_json: 'Falta la sección "files" en package.json',
        invalid_files_section_in_package_json: 'La sección "files" en package.json es inválida',
        dot_file_1_in_files_section: 'El archivo "$1" en la sección "files" de package.json es un archivo .dot',
        unexpected_eslintconfig_section_in_package_json: 'la sección eslintConfig no debe estar en package.json',
        incorrect_ecmascript_versions_in_package_json: 'Las versiones de ECMAScript utilizadas en package.json son incorrectas',
        non_recomended_dependency_1_in_package_json: 'Dependencia no recomendada "$1" en package.json',
        lack_of_workflow_file_1: 'falta el archivo de workflow "$1"',
        workflow_file_1_differs: 'el archivo de workflow "$1" difiere del template de qa-control',
        appveyor_yml_differs: 'el archivo appveyor.yml difiere del template de qa-control',
        lack_of_qa_control_in_dev_dependencies: 'qa-control debe estar en devDependencies',
        qa_control_version_mismatch_in_dev_dependencies_1_expected_2: 'La versión de qa-control en devDependencies es "$1" pero se esperaba "$2"',
        "lack_of_test_ci_script_in_package_json": 'Falta el script "test-ci" en package.json',
        sonar_in_private_package_json: 'no corresponde "qa-control.sonar" en un proyecto privado',
        forbidden_workflow_file_1_in_non_publishable: 'el proyecto no se publica: no corresponde el workflow "$1"',
        unexpected_workflow_file_1: 'el workflow "$1" no es uno de los workflows de qa-control',
        obsolete_file_1: 'el archivo "$1" es de una herramienta que ya no se usa',
        start_script_file_1_not_found: 'no existe el archivo "$1" del script start',
        start_script_file_1_without_source: 'el archivo "$1" del script start es generado (está en el .gitignore) y no se encontró su fuente',
        obsolete_key_1_in_qa_control: 'la clave "$1" de la sección qa-control del package.json es obsoleta',
        unknown_key_1_in_qa_control: 'clave desconocida "$1" en la sección qa-control del package.json',
        unknown_key_1_in_qa_control_gha: 'la clave "$1" de qa-control.gha no es un parámetro "with:" de ningún workflow',
        invalid_entry_1_in_qa_control_silenced: 'entrada inválida $1 en qa-control.silenced (debe ser un código de warning o un array [código, parámetros...])',
        cant_continue: 'no se puede continuar el control hasta corregir los problemas anteriores',
        bailing_could_be_more: '¡Qué --bail(e)! Podrían haber más problemas, correr de nuevo después de corregir estos',
    }
};

qaControl.cmdMsgs = {
    en: {
        msg_done:'Done',
        msg_nowarns:'without warnings',
        msg_langs:'Available languages',
        msg_starting: 'Starting qa-control on',
        msg_loaded: 'Loaded default configuration',
        msg_proj: 'Reading project directory',
        msg_reading: 'Reading',
        msg_skipping: 'Skipping directory',
        msg_reading_main: 'Reading "main" from',
        msg_controlling: 'Controlling project information with definitions rules version ',
        msg_checking: 'Checking rule',
        msg_fixed_issues: 'reported issues fixed',
        msg_delete_question: 'delete',
        msg_deletes_disabled: 'run with --deletes=yes to delete it',
        msg_deletes_needs_tty: '--deletes=ask needs an interactive terminal'
    },
    es: {
        msg_done:'Listo',
        msg_nowarns:'sin advertencias',
        msg_langs:'Idiomas disponibles',
        msg_starting: 'Iniciando qa-control en',
        msg_loaded: 'Confuración por defecto cargada',
        msg_proj: 'Leyendo directorio del proyecto',
        msg_reading: 'Leyendo',
        msg_skipping: 'Salteando directorio',
        msg_reading_main: 'Leyendo "main" de',
        msg_controlling: 'Controlando la información del proyecto con definiciones de reglas versión ',
        msg_checking: 'Verificando regla',
        msg_fixed_issues: 'problemas arreglados (de los previamente encontrados)',
        msg_delete_question: 'borrar',
        msg_deletes_disabled: 'correr con --deletes=yes para borrarlo',
        msg_deletes_needs_tty: '--deletes=ask necesita una terminal interactiva'
    }
};

// devuelve un buffer con los \n, \r\n, \r como \n
qaControl.fixEOL = function fixEOL(buf) {
    return buf.replace(/[^\S\r\n]*(?:\r\n?|\n)/g, os.EOL).replace(/(\r?\n)+$/g, os.EOL);
};

// bufTest debe empezar con bufStart
qaControl.startsWith = function startsWith(bufTest, bufStart) {
    return qaControl.fixEOL(bufTest).indexOf(qaControl.fixEOL(bufStart))===0;
};

qaControl.getRepositoryUrl = function getRepositoryUrl(packageJson) {
    var repo = packageJson.repository?.url ?? packageJson.repository ?? "";
    // npm admite varias sintaxis para repository; normalizamos a "owner/repo" cuando el host es github.
    // cubre: https://, git+https://, git://, ssh y la forma scp-like git@github.com:owner/repo.git
    var ghUrl = /github\.com[/:]([-a-zA-Z0-9_.]+)\/([-a-zA-Z0-9_.]+?)(?:\.git)?\/?(?:[#?].*)?$/.exec(repo);
    if(ghUrl) { return ghUrl[1]+'/'+ghUrl[2]; }
    // forma corta: "owner/repo" o "github:owner/repo"
    var shortHand = /^(?:github:)?([-a-zA-Z0-9_.]+)\/([-a-zA-Z0-9_.]+?)(?:\.git)?$/.exec(repo);
    if(shortHand) { return shortHand[1]+'/'+shortHand[2]; }
    return repo;
};

// expande los comodines del "md" de una cucarda: xxx = owner, yyy = nombre del repo,
// zzz = nombre del paquete (xxx_yyy antes que xxx para que no se rompa el par).
// Es la única fuente de verdad: la usan generateCucardas y la regla que controla el README.
/**
 * @param {string} md
 * @param {PackageJson} packageJson
 * @returns {string}
 */
qaControl.expandCucarda = function expandCucarda(md, packageJson) {
    var repoParts = qaControl.getRepositoryUrl(packageJson).split('/');
    var repo = repoParts[0];
    var repoName = repoParts[repoParts.length-1];
    return md.replace(/\bxxx_yyy\b/g, repo+'_'+repoName)
             .replace(/\bxxx\b/g, repo)
             .replace(/\byyy\b/g, repoName)
             .replace(/\bzzz\b/g, packageJson.name);
};

// una cucarda pertenece al bloque canónico si no está prohibida y su "check" (si tiene) da
// verdadero. Es el criterio que comparten generateCucardas y la regla que controla el README:
// si difirieran, el fix generaría un bloque distinto del que se exige.
/**
 * @param {QACucarda} cucarda
 * @param {PackageJson} packageJson
 * @returns {boolean}
 */
qaControl.cucardaBelongs = function cucardaBelongs(cucarda, packageJson) {
    if(cucarda.forbidden) { return false; }
    return !cucarda.check || !!cucarda.check(packageJson);
};

// devuelve el contenido para el archivo de salida (p.e. cucardas.log)
qaControl.cucaMarker = '<!-- cucardas -->';
qaControl.generateCucardas = function generateCucardas(cucardas, packageJson) {
    var cucaFileContent = qaControl.cucaMarker+'\n';
    for(var nombreCucarda in cucardas) {
        var cucarda = cucardas[nombreCucarda];
        if(qaControl.cucardaBelongs(cucarda, packageJson)) {
            cucaFileContent += qaControl.expandCucarda(cucarda.md, packageJson) +'\n';
        }
    }
    return cucaFileContent;
};

// calcula cómo quedaría el documento principal con el bloque de cucardas canónico (generateCucardas).
// Solo actúa si existe el marcador. Devuelve {mainDocName, fixedContent} si el bloque difiere, o null si ya coincide.
// Es la única fuente de verdad: la detección la usa para avisar y para armar el fix que aplica applyFixes.
/**
 * @param {ProjectInfo} info
 * @returns {{mainDocName:string, fixedContent:string}|null}
 */
qaControl.computeCucardasFix = function computeCucardasFix(info) {
    var mainDocName = qaControl.mainDoc(info.packageJson);
    var content = info.files[mainDocName].content;
    var lines = content.split(/\r\n|\r|\n/);
    var block = qaControl.cucardasBlockRange(lines);
    if(!block) { return null; }
    var cucardas = qaControl.definition.cucardas;
    var expectedLines = qaControl.generateCucardas(cucardas, info.packageJson).replace(/\n+$/,'').split('\n');
    var newContent = lines.slice(0, block.start).concat(expectedLines, lines.slice(block.end)).join('\n');
    if(qaControl.fixEOL(newContent) === qaControl.fixEOL(content)) { return null; }
    return { mainDocName: mainDocName, fixedContent: qaControl.fixEOL(newContent) };
};

// el bloque de cucardas va desde el renglón del marcador hasta el primer renglón en blanco (exclusive)
/**
 * @param {string[]} lines
 * @returns {{start:number, end:number}|null}
 */
qaControl.cucardasBlockRange = function cucardasBlockRange(lines) {
    var start = lines.findIndex(function(line){ return line.indexOf(qaControl.cucaMarker) !== -1; });
    if(start === -1) { return null; }
    var end = start+1;
    while(end < lines.length && lines[end].trim() !== '') { end++; }
    return {start:start, end:end};
};

// una cucarda es una imagen con link: [![texto](imagen)](destino), donde la dirección de la imagen es la de
// una cucarda (svg, "badge", shields.io o badgen.net) y no, por ejemplo, la de un logo
var cucardaPattern = '\\[!\\[[^\\]]*\\]\\((?=[^)\\s]*(?:svg|badge|img\\.shields\\.io|badgen\\.net))[^)\\s]*\\)\\]\\([^)\\s]*\\)';

/**
 * @param {string} text
 * @returns {string[]}
 */
function cucardasIn(text) {
    return text.match(new RegExp(cucardaPattern, 'gi')) || [];
}

// las cucardas del bloque de cucardas, o null si el documento no tiene el marcador
/**
 * @param {string} content
 * @returns {string[]|null}
 */
qaControl.cucardasOfBlock = function cucardasOfBlock(content) {
    var lines = content.split(/\r\n|\r|\n/);
    var block = qaControl.cucardasBlockRange(lines);
    return block ? cucardasIn(lines.slice(block.start+1, block.end).join('\n')) : null;
};

// las cucardas de un README: las del bloque de cucardas si lo tiene; si no, el primer grupo de cucardas
// seguidas (separadas a lo sumo por espacios o saltos de línea)
/**
 * @param {string} readme
 * @returns {string[]}
 */
qaControl.cucardasOfReadme = function cucardasOfReadme(readme) {
    var content = qaControl.inlineCucardaReferences(readme);
    return qaControl.cucardasOfBlock(content) ?? cucardasIn((new RegExp('(?:'+cucardaPattern+'\\s*)+', 'i').exec(content) || [''])[0]);
};

// reescribe las cucardas que usan referencias de Markdown ([![texto][imagen]][link] con las definiciones
// "[clave]: url" en otro lugar del documento) en la forma [![texto](imagen)](link). Las que tienen alguna
// referencia sin definición quedan como están.
/**
 * @param {string} content
 * @returns {string}
 */
qaControl.inlineCucardaReferences = function inlineCucardaReferences(content) {
    /** @type {Record<string, string>} */
    var definitions = {};
    var definitionRegExp = /^ {0,3}\[([^\]]+)\]:[ \t]*<?([^\s>]+)>?/gm;
    var definition;
    while((definition = definitionRegExp.exec(content)) !== null) {
        var key = definition[1].trim().toLowerCase();
        if(!(key in definitions)) { definitions[key] = definition[2]; }
    }
    /**
     * @param {string|undefined} url
     * @param {string|undefined} reference
     * @returns {string|undefined}
     */
    function resolve(url, reference) {
        return url ?? (reference ? definitions[reference.trim().toLowerCase()] : undefined);
    }
    return content.replace(/\[!\[([^\]]*)\](?:\(([^)\s]*)\)|\[([^\]]*)\])\](?:\(([^)\s]*)\)|\[([^\]]*)\])/g,
        /**
         * @param {string} cucarda
         * @param {string} text
         * @param {string|undefined} imageUrl
         * @param {string|undefined} imageReference
         * @param {string|undefined} linkUrl
         * @param {string|undefined} linkReference
         * @returns {string}
         */
        function(cucarda, text, imageUrl, imageReference, linkUrl, linkReference) {
            var image = resolve(imageUrl, imageReference === '' ? text : imageReference);
            var link = resolve(linkUrl, linkReference);
            return image != null && link != null ? '[!['+text+']('+image+')]('+link+')' : cucarda;
        }
    );
};

/**
 * @param {string} cucarda
 * @returns {boolean}
 */
qaControl.isQaControlCucarda = function isQaControlCucarda(cucarda) {
    return /^\[!\[qa-control\]/i.test(cucarda);
};

// la carpeta de un paquete instalado: se busca en node_modules desde fromDir hacia arriba, como lo resuelve
// Node, sin salir de la carpeta del proyecto
/**
 * @param {string} name
 * @param {string} fromDir
 * @param {string} projectDir
 * @returns {string|null}
 */
qaControl.installedPackageDir = function installedPackageDir(name, fromDir, projectDir) {
    var dir = Path.resolve(fromDir);
    var top = Path.resolve(projectDir);
    for(;;) {
        var candidate = Path.join(dir, 'node_modules', name);
        if(fs.existsSync(Path.join(candidate, 'package.json'))) { return candidate; }
        if(dir === top || Path.dirname(dir) === dir) { return null; }
        dir = Path.dirname(dir);
    }
};

/**
 * @param {string} packageDir
 * @returns {string}
 */
qaControl.readmeOfPackage = function readmeOfPackage(packageDir) {
    var readmeName = fs.readdirSync(packageDir).find(function(fileName){ return /^readme(\.(md|markdown))?$/i.test(fileName); });
    return readmeName ? fs.readFileSync(Path.join(packageDir, readmeName), 'utf8') : '';
};

// el repositorio del paquete (GitHub u otro) o, si no lo declara, su página en npm
/**
 * @param {PackageJson} packageJson
 * @returns {string}
 */
qaControl.packageLink = function packageLink(packageJson) {
    var repo = qaControl.getRepositoryUrl(packageJson);
    if(/^[-a-zA-Z0-9_.]+\/[-a-zA-Z0-9_.]+$/.test(repo)) { return 'https://github.com/'+repo; }
    if(/^(git\+)?https?:\/\//.test(repo)) { return repo.replace(/^git\+/, '').replace(/\.git$/, ''); }
    return 'https://www.npmjs.com/package/'+packageJson.name;
};

/**
 * @typedef {{link:string, cucardas:string[], notInstalled?:boolean}} QaControlMdEntry
 */

/**
 * @param {string} title
 * @param {Record<string, QaControlMdEntry>} entries
 * @returns {string}
 */
function qaControlMdSection(title, entries) {
    var names = Object.keys(entries).sort();
    if(!names.length) { return ''; }
    return '\n## '+title+'\n\n| package | badges |\n|---|---|\n'+names.map(function(name){
        var entry = entries[name];
        return '| ['+name+']('+entry.link+') | '+(entry.notInstalled ? 'not installed' : entry.cucardas.join(' '))+' |\n';
    }).join('');
}

qaControl.qaControlLocalMdName = 'qa-control-local.md';

/**
 * @typedef {'info'|'low'|'moderate'|'high'|'critical'} NpmAuditSeverity
 * @typedef {Record<NpmAuditSeverity, number>} NpmAuditCounts
 * @typedef {{level:string|null, prod:NpmAuditCounts|null, all:NpmAuditCounts|null}} NpmAuditResults
 */

/** @type {NpmAuditSeverity[]} */
qaControl.npmAuditSeverities = ['info', 'low', 'moderate', 'high', 'critical'];

// los valores de --audit-level de npm audit
qaControl.npmAuditLevels = ['info', 'low', 'moderate', 'high', 'critical', 'none'];

// lo escribe el workflow de CI: cada sección empieza con un renglón {"section": "..."} (en un solo renglón);
// la de audit-level tiene además "value" y las de audit-prod y audit-all siguen con la salida de
// npm audit --json, con --omit=dev y sin él
qaControl.npmAuditResultsFileName = 'local-audit-results.txt';

qaControl.npmAuditWarnings = [
    'vulnerable_dependencies_1',
    'lack_of_npm_audit_results_file_1',
    'invalid_npm_audit_level_1',
    'npm_audit_results_not_available_in_section_1'
];

/**
 * @param {string} line
 * @returns {{section:string, value?:unknown}|null}
 */
function npmAuditSectionMarker(line) {
    if(!line.startsWith('{"section"')) { return null; }
    var marker;
    try {
        marker = JSON.parse(line);
    } catch(err) {
        // no es un marcador: queda como contenido de la sección y, si la rompe, se informa que no tiene resultados
        return null;
    }
    return typeof marker?.section === 'string' ? marker : null;
}

// las cantidades por severidad de la salida de npm audit --json; null si no tiene resultados
// (por ejemplo, si npm audit no pudo hacer el control): eso lo informa la regla npm_audit
/**
 * @param {string[]|undefined} lines
 * @returns {NpmAuditCounts|null}
 */
function npmAuditCountsOf(lines) {
    if(lines == null) { return null; }
    var audit;
    try {
        audit = JSON.parse(lines.join('\n'));
    } catch(err) {
        return null;
    }
    var counts = audit?.metadata?.vulnerabilities;
    return counts != null && typeof counts === 'object' ? counts : null;
}

// null si no existe el archivo
/**
 * @param {string} projectDir
 * @returns {NpmAuditResults|null}
 */
qaControl.readNpmAuditResults = function readNpmAuditResults(projectDir) {
    var path = Path.join(projectDir, qaControl.npmAuditResultsFileName);
    if(!fs.existsSync(path)) { return null; }
    /** @type {Record<string, {marker:{section:string, value?:unknown}, lines:string[]}>} */
    var sections = {};
    var current = null;
    fs.readFileSync(path, 'utf8').split(/\r?\n/).forEach(function(line){
        var marker = npmAuditSectionMarker(line);
        if(marker) {
            current = {marker:marker, lines:[]};
            sections[marker.section] = current;
        } else if(current) {
            current.lines.push(line);
        }
    });
    var level = sections['audit-level']?.marker.value;
    return {
        level: typeof level === 'string' ? level : null,
        prod: npmAuditCountsOf(sections['audit-prod']?.lines),
        all: npmAuditCountsOf(sections['audit-all']?.lines)
    };
};

/**
 * @param {NpmAuditCounts} counts
 * @param {NpmAuditSeverity[]} severities
 * @returns {string}
 */
function npmAuditCountsList(counts, severities) {
    return severities.map(function(severity){ return counts[severity]+' '+severity; }).join(', ');
}

// como el resumen de npm audit: "0 vulnerabilities", "7 moderate severity vulnerabilities" o
// "16 vulnerabilities (2 low, 3 moderate, 9 high, 2 critical)" para las de producción, seguido de
// "; dev adds 9 high, 2 critical" con las severidades de dev más graves que la mayor de producción
/**
 * @param {NpmAuditCounts} prod
 * @param {NpmAuditCounts} all
 * @returns {string}
 */
qaControl.npmAuditText = function npmAuditText(prod, all) {
    var severities = qaControl.npmAuditSeverities;
    var present = severities.filter(function(severity){ return prod[severity] > 0; });
    var total = present.reduce(function(sum, severity){ return sum + prod[severity]; }, 0);
    var text;
    if(present.length === 0) {
        text = '0 vulnerabilities';
    } else if(present.length === 1) {
        text = total+' '+present[0]+' severity '+(total === 1 ? 'vulnerability' : 'vulnerabilities');
    } else {
        text = total+' vulnerabilities ('+npmAuditCountsList(prod, present)+')';
    }
    var maxProd = severities.reduce(function(max, severity, index){ return prod[severity] > 0 ? index : max; }, -1);
    var devAdds = severities.slice(maxProd + 1).filter(function(severity){ return all[severity] > 0; });
    return text + (devAdds.length ? '; dev adds '+npmAuditCountsList(all, devAdds) : '');
};

/**
 * @param {NpmAuditCounts} prod
 * @param {string} level
 * @returns {boolean}
 */
qaControl.npmAuditExceedsLevel = function npmAuditExceedsLevel(prod, level) {
    var levelIndex = qaControl.npmAuditSeverities.indexOf(/** @type {NpmAuditSeverity} */ (level));
    if(levelIndex === -1) { return false; }
    return qaControl.npmAuditSeverities.slice(levelIndex).some(function(severity){ return prod[severity] > 0; });
};

// la grilla de resultados de los controles: el de npm audit (solo en el CI) y el de las convenciones
/**
 * @param {ProjectInfo} info
 * @param {Warning[]} warns
 * @returns {string}
 */
qaControl.resultsSection = function resultsSection(info, warns) {
    var ids = warns.map(function(warn){ return warn.warning; });
    var rows = [];
    if(qaControl.inCi) {
        var results = qaControl.readNpmAuditResults(info.projectDir);
        var auditResult = results?.prod == null || results?.all == null ? 'npm audit gave no results'
            : (ids.indexOf('vulnerable_dependencies_1') !== -1 ? 'failure: ' : '')+qaControl.npmAuditText(results.prod, results.all);
        rows.push('| vulnerable dependencies (npm audit, level '+(results?.level ?? 'unknown')+') | '+auditResult+' |\n');
    }
    var conventionsFailed = ids.some(function(id){ return qaControl.npmAuditWarnings.indexOf(id) === -1; });
    rows.push('| dev conventions (qa-control) | '+(conventionsFailed ? 'failure' : 'success')+' |\n');
    return '### Results\n\n| Control | Status |\n| --- | :---: |\n'+rows.join('');
};

// en el CI, el aviso de GitHub Actions cuando hay vulnerabilidades, de producción o de dev
/**
 * @param {string} projectDir
 * @returns {string|null}
 */
qaControl.npmAuditAnnotation = function npmAuditAnnotation(projectDir) {
    var results = qaControl.readNpmAuditResults(projectDir);
    if(results?.prod == null || results?.all == null) { return null; }
    var all = results.all;
    if(!qaControl.npmAuditSeverities.some(function(severity){ return all[severity] > 0; })) { return null; }
    return '::warning title=Vulnerable dependencies::'+qaControl.npmAuditText(results.prod, all);
};

// arma qa-control-local.md: el nombre del proyecto con sus cucardas, la grilla de resultados y las cucardas de sus dependencias instaladas
// (dependencies, no devDependencies) a cualquier profundidad. En la primera sección van las que tienen la
// cucarda qa-control y en la segunda las directas que no la tienen.
/**
 * @param {ProjectInfo} info
 * @param {Warning[]} warns
 * @returns {{content:string, notInstalled:string[], lackOfNodeModules:boolean}}
 */
qaControl.generateQaControlLocalMd = function generateQaControlLocalMd(info, warns) {
    var projectDir = info.projectDir;
    var dependencies = Object.keys(info.packageJson.dependencies || {});
    var devDependencies = Object.keys(info.packageJson.devDependencies || {});
    var mainDoc = info.files[qaControl.mainDoc(info.packageJson)];
    var ownCucardas = mainDoc && mainDoc.content != null ? qaControl.cucardasOfBlock(mainDoc.content) || [] : [];
    /** @type {Record<string, QaControlMdEntry>} */
    var underQaControl = {};
    /** @type {Record<string, QaControlMdEntry>} */
    var directOutOfQaControl = {};
    /** @type {Record<string, QaControlMdEntry>} */
    var devDependenciesEntries = {};
    /** @type {string[]} */
    var notInstalled = [];
    var lackOfNodeModules = dependencies.length > 0 && !fs.existsSync(Path.join(projectDir, 'node_modules'));
    if(!lackOfNodeModules) {
        visitInstalledDependencies(dependencies, projectDir, notInstalled).forEach(function(visited){
            if(visited.underQaControl) {
                underQaControl[visited.name] = visited.entry;
            } else if(visited.direct) {
                directOutOfQaControl[visited.name] = visited.entry;
            }
        });
        // las devDependencies que no están instaladas no se informan como advertencia: figuran en la lista
        /** @type {string[]} */
        var devNotInstalled = [];
        visitInstalledDependencies(devDependencies, projectDir, devNotInstalled).forEach(function(visited){
            if(visited.name in underQaControl || visited.name in directOutOfQaControl) { return; }
            if(visited.underQaControl || visited.direct) {
                devDependenciesEntries[visited.name] = visited.entry;
            }
        });
        devNotInstalled.filter(function(name){ return devDependencies.indexOf(name) !== -1; }).forEach(function(name){
            devDependenciesEntries[name] = {link:'https://www.npmjs.com/package/'+name, cucardas:[], notInstalled:true};
        });
    }
    return {
        content: '# '+info.packageJson.name+'\n'
            +(ownCucardas.length ? '\n'+ownCucardas.join(' ')+'\n' : '')
            +'\n'+qaControl.resultsSection(info, warns)
            +qaControlMdSection('Dependencies under qa-control', underQaControl)
            +qaControlMdSection('Direct dependencies out of qa-control', directOutOfQaControl)
            +qaControlMdSection('Dev dependencies', devDependenciesEntries),
        notInstalled: notInstalled.sort(),
        lackOfNodeModules: lackOfNodeModules
    };
};

/**
 * @typedef {{name:string, entry:QaControlMdEntry, direct:boolean, underQaControl:boolean}} VisitedDependency
 */

// recorre a lo ancho los paquetes instalados a partir de las dependencias directas, siguiendo las dependencies
// de cada uno: las directas se visitan antes que cualquier otra aparición del mismo paquete.
// Agrega a notInstalled las que no encuentra.
/**
 * @param {string[]} directNames
 * @param {string} projectDir
 * @param {string[]} notInstalled
 * @returns {VisitedDependency[]}
 */
function visitInstalledDependencies(directNames, projectDir, notInstalled) {
    /** @type {VisitedDependency[]} */
    var visited = [];
    /** @type {Record<string, boolean>} */
    var visitedDirs = {};
    /** @type {{name:string, fromDir:string, direct:boolean}[]} */
    var pending = directNames.map(function(name){
        return {name:name, fromDir:projectDir, direct:true};
    });
    while(pending.length) {
        var dependency = pending.shift();
        var dir = qaControl.installedPackageDir(dependency.name, dependency.fromDir, projectDir);
        if(!dir) {
            if(notInstalled.indexOf(dependency.name) === -1) { notInstalled.push(dependency.name); }
            continue;
        }
        if(visitedDirs[dir]) { continue; }
        visitedDirs[dir] = true;
        /** @type {PackageJson} */
        var dependencyPackageJson = fs.readJsonSync(Path.join(dir, 'package.json'));
        var cucardas = qaControl.cucardasOfReadme(qaControl.readmeOfPackage(dir));
        visited.push({
            name: dependency.name,
            entry: {link:qaControl.packageLink(dependencyPackageJson), cucardas:cucardas},
            direct: dependency.direct,
            underQaControl: cucardas.some(qaControl.isQaControlCucarda)
        });
        for(var name of Object.keys(dependencyPackageJson.dependencies || {})) {
            pending.push({name:name, fromDir:dir, direct:false});
        }
    }
    return visited;
}

// sin node_modules no se escribe: no hay de dónde tomar las cucardas de las dependencias
/**
 * @param {ProjectInfo} info
 * @param {Warning[]} warns
 */
qaControl.writeQaControlLocalMd = function writeQaControlLocalMd(info, warns) {
    if(!info.packageJson) { return; }
    var generated = qaControl.generateQaControlLocalMd(info, warns);
    if(generated.lackOfNodeModules) { return; }
    fs.writeFileSync(Path.join(info.projectDir, qaControl.qaControlLocalMdName), qaControl.fixEOL(generated.content), 'utf8');
};

qaControl.checkLintConfig = function checkLintConfig(info, lintConfigName, warnLackOf, requiredOptions, warnIncorrect, scoring) {
    var warns = [];
    if(!(lintConfigName in info.packageJson)) {
        warns.push({warning:warnLackOf, scoring:{mandatory:1}});
    }
    else {
        var checkedOptions = info.packageJson[lintConfigName];
        for(var op in requiredOptions) {
            if((false === op in checkedOptions) || JSON.stringify(checkedOptions[op]) !== JSON.stringify(requiredOptions[op])) {
                if(qaControl.verbose){
                    if(false === op in checkedOptions) {
                        console.log("  "+lintConfigName+": Missing property '"+op+"'");
                    } else {
                        console.log("  "+lintConfigName+": property '"+op+"' differs\n    '"+JSON.stringify(checkedOptions[op])+
                                    "'\n    '"+JSON.stringify(requiredOptions[op])+"'");
                    }
                }
                warns.push({warning:warnIncorrect, params:[op], scoring:scoring});
            }
        }
    }
    return warns;
};

qaControl.checkDepVerNumberFormat = function checkDepVerNumberFormat(info) {
    var warns = [];
    if("dependencies" in info.packageJson) {
        for(var depName in info.packageJson.dependencies) {
            var versionNumber = info.packageJson.dependencies[depName];
            if(! semver.valid(versionNumber.match(/^([\^~])/) ? versionNumber.substring(1) : versionNumber)) {
                warns.push({warning:'invalid_dependency_version_number_format_in_dep_1', params:[depName], scoring:{conventions:1}});
            }
        }
    }
    return warns;
};

qaControl.nodeVerInTravisRE = /[678]/;

qaControl.verbose = false;
qaControl.fixMode = false;
// 'ask' | 'yes' | 'no': política para las correcciones que borran archivos
qaControl.deletes = 'ask';
qaControl.codes = false;
qaControl.cucardas_always = false;
qaControl.repoIs = null;
qaControl.inCi = false;
qaControl.definition = require("./definition/definition.js")(qaControl);

qaControl.lang = process.env.qa_control_lang || 'en';

// el documento principal del proyecto: el que declara qa-control.fileNameMainDoc o, si no, el de la definición
/**
 * @param {PackageJson} packageJson
 * @returns {string}
 */
qaControl.mainDoc = function mainDoc(packageJson) {
    return packageJson?.['qa-control']?.fileNameMainDoc ?? qaControl.definition.fileNameMainDoc;
};

// un elemento de qa-control.silenced es un código (silencia ese warning siempre) o un array
// [código, param1, ...] que lo silencia solo si los parámetros coinciden con los primeros del warning
/**
 * @param {SilencedEntry[]} silenced
 * @param {Warning} warn
 * @returns {boolean}
 */
qaControl.isSilenced = function isSilenced(silenced, warn) {
    return silenced.some(function(entry) {
        if(typeof entry === 'string') { return entry === warn.warning; }
        if(!Array.isArray(entry) || entry[0] !== warn.warning) { return false; }
        return entry.slice(1).every(function(param, i) { return (warn.params || [])[i] === param; });
    });
};

qaControl.first = function first(toWhat){
    return function(part){
        return part.substring(0, 1)[toWhat]()+part.substring(1);
    };
};

qaControl.jsProjectName = function jsProjectName(projectName) {
    var parts = projectName.split('-');
    return parts.map(qaControl.first("toUpperCase")).join('');
};

qaControl.configReady=false;
var configReading=Promise.resolve().then(function(){
    // only for test, in production this sleep must gone
    return bestGlobals.sleep(500);
}).then(function(){
    qaControl.configReady=true;
}).catch(function(err){
    console.log('UNABLE TO LOAD CONFIGURATION');
    console.log('error',err);
    console.log('stack',err.stack);
});

qaControl.dumpComparison = function (id, obtained, expected, message) {
    console.error('!compareContent:', id, message ?? '');
    fs.writeFileSync(`local-${id}.obtained.txt`, obtained, 'utf8');
    fs.writeFileSync(`local-${id}.expected.txt`, expected, 'utf8');
}

// adjunta al warning cómo repararlo. La propiedad no es enumerable: el warning se sigue comparando
// y serializando como si solo tuviera warning/params/scoring, y applyFixes la lee para corregir.
/**
 * @param {Warning} warn
 * @param {WarningFix} fix
 * @returns {Warning}
 */
qaControl.withFix = function withFix(warn, fix) {
    Object.defineProperty(warn, 'fix', {value:fix, enumerable:false, writable:true, configurable:true});
    return warn;
}

// compara sin escribir: la corrección la aplica applyFixes con el fix que arma la regla
qaControl.compareContent = function (obtained, expected, id, message) {
    const result = qaControl.fixEOL(obtained) === qaControl.fixEOL(expected);
    if (qaControl.verbose || process.env.VERBOSE === id && !result) {
        qaControl.dumpComparison(id, obtained, expected, message);
    }
    return result;
}

// pregunta por consola si se borra un archivo. Solo se usa con --deletes=ask, que requiere una
// terminal interactiva: sin TTY no hay quién responda y no se borra.
/**
 * @param {string} path
 * @returns {Promise<boolean>}
 */
qaControl.askDelete = function askDelete(path) {
    var cmsgs = qaControl.cmdMsgs[qaControl.lang];
    if(!process.stdin.isTTY) {
        console.log('NOT DELETED:', path, '-', cmsgs.msg_deletes_needs_tty);
        return Promise.resolve(false);
    }
    return new Promise(function(resolve, reject) {
        var rl = readline.createInterface({input:process.stdin, output:process.stdout});
        rl.question(cmsgs.msg_delete_question+' '+path+' [y/N] ', function(answer) {
            rl.close();
            resolve(/^\s*(y|s)/i.test(answer));
        });
        rl.on('error', reject);
    });
};

// decide si se borra un archivo según --deletes: 'yes' borra, 'no' informa lo que borraría,
// 'ask' (por defecto) pregunta. Borrar es la única corrección que destruye información, por eso
// no se hace sin confirmación explícita.
/**
 * @param {string} path
 * @returns {Promise<boolean>}
 */
qaControl.confirmDelete = function confirmDelete(path) {
    var cmsgs = qaControl.cmdMsgs[qaControl.lang];
    if(qaControl.deletes === 'yes') { return Promise.resolve(true); }
    if(qaControl.deletes === 'no') {
        console.log('NOT DELETED:', path, '-', cmsgs.msg_deletes_disabled);
        return Promise.resolve(false);
    }
    return qaControl.askDelete(path);
};

// aplica las reparaciones que la detección adjuntó a los warnings (propiedad "fix"). Solo se corrige
// lo que se reportó: applyFixes no busca problemas nuevos ni vuelve a evaluar reglas.
// Devuelve la cantidad de warnings efectivamente reparados.
/**
 * @param {ProjectInfo} info
 * @param {Warning[]} warns
 * @returns {Promise<number>}
 */
qaControl.applyFixes = function applyFixes(info, warns) {
    var fixedCount = 0;
    return warns.reduce(function(chain, warn) {
        return chain.then(function() {
            var fix = warn.fix;
            if(!fix) { return; }
            if(fix.action === 'copy') {
                fs.copySync(fix.from, fix.to);
                console.log('CREATED:', fix.to);
            } else if(fix.action === 'delete') {
                return qaControl.confirmDelete(fix.path).then(function(confirmed) {
                    if(!confirmed) { return; }
                    fs.removeSync(fix.path);
                    console.log('DELETED:', fix.path);
                    fixedCount++;
                });
            } else {
                var content = qaControl.fixEOL(fix.content);
                var existed = fs.existsSync(fix.path);
                fs.outputFileSync(fix.path, content, 'utf8');
                console.log(existed ? 'FIXED:' : 'CREATED:', fix.path);
                // algunas reglas posteriores leen el contenido desde info.files (por ejemplo multilang)
                if(fix.updateFile && info.files[fix.updateFile]) {
                    info.files[fix.updateFile].content = content;
                }
            }
            fixedCount++;
        });
    }, Promise.resolve()).then(function() {
        return fixedCount;
    });
};

qaControl.loadProject = function loadProject(projectDir) {
    var info = /** @type {ProjectInfo} */ ({projectDir:projectDir});
    var cmsgs = qaControl.cmdMsgs[qaControl.lang];
    if(qaControl.verbose) { process.stdout.write(cmsgs.msg_starting+projectDir+"'...\n"); }
    return Promise.resolve().then(function(){
        if(!qaControl.configReady) { return configReading; }
    }).then(function(){
        if(qaControl.verbose) { process.stdout.write(cmsgs.msg_loaded+"\n"); }
        if(!projectDir) { throw new Error('null projectDir'); }
        return fs.exists(projectDir);
    }).then(function(exists) {
        if(!exists) { throw new Error("'"+projectDir+"' does not exists"); }
        return fs.stat(projectDir);
    }).then(function(stat){
        if(! stat.isDirectory()) {
            throw new Error("'"+projectDir+"' is not a directory");
        }
        if(qaControl.verbose) { process.stdout.write(cmsgs.msg_proj+"...\n"); }
        return fs.readdir(projectDir);
    }).then(function(files) {
        info.files = {};
        files = files.filter(function(f){ return f !== 'cucardas.log'; });
        for(var f in files) { info.files[files[f]] = {}; }
        if(files.indexOf('package.json') !== -1) {
            info.packageJson = /** @type {PackageJson} */ ({});
        }
        return Promise.all(files.map(function(file){
            var iFile = Path.normalize(projectDir+'/'+file);
            return Promise.resolve().then(function() {
                return fs.stat(iFile);
            }).then(function(stat) {
                if(stat.isFile()) {
                    if(qaControl.verbose) { process.stdout.write(cmsgs.msg_reading+" '"+iFile+"'...\n"); }
                    return fs.readFile(iFile, 'utf8').then(function(content){
                        info.files[file].content = stripBom(content);
                    });
                } else {
                    if(qaControl.verbose) { process.stdout.write(cmsgs.msg_skipping+" '"+iFile+"'.\n"); }
                    delete info.files[file]; // not a file, we erase it
                }
            });
        })).then(function() {
            if(info.files['package.json']){
                info.packageJson = JSON.parse(info.files['package.json'].content);
                var mainName = info.packageJson.main;
                if(info.packageJson.main && false === mainName in info.files) {
                    info.files[mainName] = {};
                    var mainFile = Path.normalize(projectDir+'/'+mainName);
                    if(qaControl.verbose) { process.stdout.write(cmsgs.msg_reading_main+" '"+mainFile+"'...\n"); }
                    return fs.stat(mainFile).then(function(stat) {
                        if(stat.isFile()) {
                            return fs.readFile(mainFile, 'utf8').then(function(content) {
                                info.files[mainName].content = stripBom(content);
                            });
                        }
                    }).catch(function(err) {
                        if(err.code === 'ENOENT') {
                            delete info.files[mainName];
                        } else {
                            throw err;
                        }
                    });
                }
            }
        });
    }).then(function() {
        return qaControl.loadExistingPaths(info);
    }).then(function() {
        return info;
    });
};

/**
 * Levanta cuáles de los paths que controlan las reglas (definition.pathsToCheck) existen, y si son archivo o carpeta.
 * @param {ProjectInfo} info
 * @returns {Promise<void>}
 */
qaControl.loadExistingPaths = function loadExistingPaths(info) {
    info.existingPaths = {};
    if(!info.packageJson) { return Promise.resolve(); }
    return Promise.all(qaControl.definition.pathsToCheck(info).map(function(path) {
        return fs.stat(Path.join(info.projectDir, path)).then(function(stat) {
            info.existingPaths[path] = stat.isDirectory() ? 'directory' : 'file';
        }, function(err) {
            if(err.code !== 'ENOENT' && err.code !== 'ENOTDIR') { throw err; }
        });
    })).then(function() {});
};

/**
 *
 * @param {ProjectInfo} info
 * @param {QAOptions} [opts]
 * @returns
 */
qaControl.controlInfo=function controlInfo(info, opts){
    var resultWarnings=[];
    var existingWarnings={};
    var cmsgs = qaControl.cmdMsgs[qaControl.lang];
    var rules = qaControl.definition.rules;
    var silenced = ((info.packageJson || {})['qa-control'] || {}).silenced || [];
    var cadenaDePromesas = Promise.resolve(/** @type {Warning[]} */ ([]));
    info.scoring = opts && opts.scoring;
    var bailed = false;
    info.warningCount = 0;
    forEach(rules, function(rule, ruleName) {
        rule.checks.forEach(function(checkInfo){
            cadenaDePromesas = cadenaDePromesas.then(function() {
                if(rule.eclipsers && rule.eclipsers.some(function(warning){ return existingWarnings[warning]; })){
                    return [];
                }
                if(qaControl.verbose) { process.stdout.write(cmsgs.msg_checking+" '"+ruleName+"'...\n"); }
                return checkInfo.warnings(info);
            }).then(function(warningsOfThisRule) {
                var activeWarnings = warningsOfThisRule.filter(function(w){ return !qaControl.isSilenced(silenced, w); });
                if(activeWarnings.length) {
                    resultWarnings=resultWarnings.concat(activeWarnings);
                    activeWarnings.forEach(function(warning){
                        existingWarnings[warning.warning]=true;
                    });
                    if(rule.couldBail && opts && opts.bail) {
                        bailed = true;
                        throw new Error("ruleIsAborting");
                    }
                    if(rule.mustAbort) {
                        throw new Error("ruleIsAborting");
                    }
                }
                if(!rule.independent) { info.warningCount += activeWarnings.length; }
                return resultWarnings;
            });
        });
    });
    cadenaDePromesas=cadenaDePromesas.catch(function(err) {
        if(err.message !== 'ruleIsAborting') {
            throw err;
        }
    }).then(function(){
        if(bailed) { resultWarnings.push({warning:'bailing_could_be_more'}); }
        return resultWarnings;
    });
    return cadenaDePromesas;
};

qaControl.stringizeWarnings = function stringizeWarnings(warns, lang) {
    var warnStr = '';
    return Promise.resolve().then(function() {
        //console.log("stringizeWarnings(", warns, ",", lang, ")");
        if(qaControl.verbose && warns.length) { process.stdout.write("Making warnings readable...\n"); }
        var messages = qaControl.msgs[lang];
        warns.forEach(function(warn) {
            var msg = messages[warn.warning] || qaControl.msgs.en[warn.warning] || warn.warning;
            //console.log("message", msg, warn);
            // los parámetros son los $N que aparecen en el texto (el código del warning no indica nada sobre parámetros).
            // Si el warning no trae el parámetro N, el $N queda visible en el mensaje.
            var params = warn.params || [];
            msg = msg.replace(/\$(\d+)/g, function(placeholder, number) {
                var index = Number(number) - 1;
                return index < params.length ? String(params[index]) : placeholder;
            });
            if(qaControl.verbose) {
                warnStr += 'WARNING: ';
            }
            if(qaControl.codes) {
                warnStr += warn.warning + ': ';
            }
            warnStr += msg + '\n';
        });
        return warnStr;
    });
};

// agrega al array qa-control.silenced del package.json los warnings activos detectados en esta
// corrida (creando el array si no existe): los que tienen parámetros como [código, params...] para
// no silenciar otros casos del mismo warning, y los demás por su código. Reescribe package.json con
// la indentación detectada (opción A: se acepta la normalización de formato, como hace ncu -u).
/**
 * @param {ProjectInfo} info
 * @param {Warning[]} warns
 */
qaControl.addToSilenced = function addToSilenced(info, warns){
    if(!info.packageJson || !info.files['package.json']) {
        console.log('ADD-TO-SILENCED: no package.json to update');
        return;
    }
    var qac = info.packageJson['qa-control'];
    if(!qac) {
        console.log('ADD-TO-SILENCED: no "qa-control" section in package.json');
        return;
    }
    var current = qac.silenced || [];
    /** @type {SilencedEntry[]} */
    var added = [];
    warns.forEach(function(warn){
        var code = warn.warning;
        if(code === 'bailing_could_be_more' || code === 'cant_continue') { return; }
        if(!qaControl.isSilenced(current.concat(added), warn)) {
            added.push(warn.params && warn.params.length ? [code].concat(warn.params) : code);
        }
    });
    if(!added.length) {
        console.log('ADD-TO-SILENCED: nothing to silence');
        return;
    }
    qac.silenced = current.concat(added);
    var newContent = qaControl.stringifyPackageJson(info, info.packageJson);
    var fixPath = Path.join(info.projectDir, 'package.json');
    fs.writeFileSync(fixPath, newContent, 'utf8');
    info.files['package.json'].content = newContent;
    console.log('SILENCED:', fixPath, '-', added.map(function(entry){ return JSON.stringify(entry); }).join(', '));
};

// serializa un package.json respetando la indentación detectada en el original
/**
 * @param {ProjectInfo} info
 * @param {PackageJson} packageJson
 * @returns {string}
 */
qaControl.stringifyPackageJson = function stringifyPackageJson(info, packageJson){
    var indentMatch = info.files['package.json'].content.match(/\n([ \t]+)\S/);
    var indent = indentMatch ? indentMatch[1] : '  ';
    return qaControl.fixEOL(JSON.stringify(packageJson, null, indent) + '\n');
};

// arma el fix que reescribe el package.json del proyecto con el contenido dado
/**
 * @param {ProjectInfo} info
 * @param {PackageJson} packageJson
 * @returns {WarningFix}
 */
qaControl.packageJsonFix = function packageJsonFix(info, packageJson){
    return {
        action: 'write',
        path: Path.join(info.projectDir, 'package.json'),
        content: qaControl.stringifyPackageJson(info, packageJson),
        updateFile: 'package.json'
    };
};

// calcula el package.json con la sección "qa-control" agregada, con los valores por defecto de
// las secciones obligatorias. "type" no se puede inferir del proyecto: se escribe "lib" para que
// el usuario lo revise. No escribe nada: devuelve el fix para que lo aplique applyFixes.
/**
 * @param {ProjectInfo} info
 * @returns {WarningFix|null}
 */
qaControl.computeQaControlSectionFix = function computeQaControlSectionFix(info){
    if(!info.packageJson || !info.files['package.json']) { return null; }
    return qaControl.packageJsonFix(info, Object.assign({}, info.packageJson, {'qa-control':{
        'run-in': 'server',
        type: 'lib'
    }}));
};

// calcula el package.json sin las claves indicadas de la sección "qa-control", conservando la
// indentación del original. No escribe nada: devuelve el fix para que lo aplique applyFixes.
/**
 * @param {ProjectInfo} info
 * @param {string[]} keys
 * @returns {WarningFix|null}
 */
qaControl.computeQaControlKeyRemovalFix = function computeQaControlKeyRemovalFix(info, keys){
    if(!info.packageJson || !info.files['package.json']) { return null; }
    var qaSection = Object.assign({}, info.packageJson['qa-control']);
    keys.forEach(function(key){ delete qaSection[/** @type {keyof QAControlSection} */ (key)]; });
    return qaControl.packageJsonFix(info, Object.assign({}, info.packageJson, {'qa-control':qaSection}));
};

// detecta (sin corregir), y con --fix aplica solo lo detectado y vuelve a detectar desde cero
// (releyendo el proyecto del disco) para informar lo que quedó pendiente. La corrección de un
// problema puede destrabar reglas que se cortaron por cant_continue: esas se ven en la corrida
// siguiente, por eso --fix puede necesitar correrse varias veces.
qaControl.controlProject=function controlProject(projectDir, opts){
    qaControl.verbose = opts && opts.verbose;
    qaControl.fixMode = opts && opts.fix;
    qaControl.codes = opts && opts.codes;
    qaControl.cucardas_always = opts && opts.cucardas;
    qaControl.repoIs = (opts && opts.repoIs) || null;
    qaControl.deletes = (opts && opts.deletes) || 'ask';
    qaControl.inCi = (opts && opts.inCi) || false;
    /** @type {ProjectInfo|null} */
    var lastInfo = null;
    function detect(){
        return qaControl.loadProject(projectDir).then(function(info){
            lastInfo = info;
            return qaControl.controlInfo(info, opts).then(function(warns){
                return {info:info, warns:warns};
            });
        });
    }
    return Promise.resolve().then(detect).then(function(first){
        if(!qaControl.fixMode) {
            if(opts && opts.addToSilenced) { qaControl.addToSilenced(first.info, first.warns); }
            return first.warns;
        }
        return qaControl.applyFixes(first.info, first.warns).then(function(fixedCount){
            if(!fixedCount) {
                if(opts && opts.addToSilenced) { qaControl.addToSilenced(first.info, first.warns); }
                return first.warns;
            }
            var cmsgs = qaControl.cmdMsgs[qaControl.lang];
            console.log(fixedCount, cmsgs.msg_fixed_issues);
            return detect().then(function(second){
                if(opts && opts.addToSilenced) { qaControl.addToSilenced(second.info, second.warns); }
                return second.warns;
            });
        });
    }).then(function(warns){
        if(lastInfo) { qaControl.writeQaControlLocalMd(lastInfo, warns); }
        if(qaControl.inCi) {
            var annotation = qaControl.npmAuditAnnotation(projectDir);
            if(annotation) { process.stdout.write(annotation+'\n'); }
        }
        return warns;
    });
};

qaControl.main=function main(parameters) {
    return Promise.resolve().then(function() {
        if(parameters.listLangs) {
            var msgLang =qaControl.cmdMsgs[parameters.lang || 'en'].msg_langs;
            process.stdout.write(msgLang+':');
            for(var lang in qaControl.msgs) { process.stdout.write(" "+lang); }
            process.stdout.write("\n");
        } else {
            qaControl.lang = parameters.lang || "en";
            return qaControl.controlProject(parameters.projectDir, parameters).then(function(warns) {
                return qaControl.stringizeWarnings(warns, qaControl.lang);
            }).then(function(warnString) {
                process.stdout.write(warnString);
                return warnString;
            });
        }
    });
};

module.exports = qaControl;
