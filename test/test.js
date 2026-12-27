"use strict";

var expect = require('expect.js');
var qaControl = require('..');
var fs = require('fs-extra');
var Path = require('path');
var yaml = require('js-yaml');
var OS = require('os');

// Registro de los ids de warnings que se generan durante los tests: al terminar se controla que todos
// tengan mensaje en inglés y en castellano. Para registrarlos se envuelven las funciones de las reglas
// y controlInfo (que agrega bailing_could_be_more). Se hace al cargar este archivo, antes de que los
// describe tomen las funciones de las reglas.
/** @type {Record<string, string>} id del warning -> primer test que lo generó */
var generatedWarningIds = {};
var currentTestTitle = '(fuera de un test)';
/** @param {Warning[]} warns */
function registerWarningIds(warns) {
    warns.forEach(function(warn) {
        if(!(warn.warning in generatedWarningIds)) {
            generatedWarningIds[warn.warning] = currentTestTitle;
        }
    });
    return warns;
}
/**
 * @param {Function} original
 * @returns {Function} la misma función, registrando los warnings que devuelve (en forma directa o en una promesa)
 */
function registeringWarnings(original) {
    return function() {
        var result = original.apply(this, arguments);
        // algunas reglas devuelven el array directamente y algunos tests lo usan sin esperar una promesa
        return result && typeof result.then === 'function' ? result.then(registerWarningIds) : registerWarningIds(result);
    };
}
Object.keys(qaControl.definition.rules).forEach(function(ruleName) {
    qaControl.definition.rules[ruleName].checks.forEach(function(checkInfo) {
        checkInfo.warnings = registeringWarnings(checkInfo.warnings);
    });
});
qaControl.controlInfo = registeringWarnings(qaControl.controlInfo);
beforeEach(function() {
    currentTestTitle = this.currentTest ? this.currentTest.fullTitle() : '(fuera de un test)';
});
after(function() {
    var lackingMessages = [];
    Object.keys(generatedWarningIds).forEach(function(id) {
        ['en', 'es'].forEach(function(lang) {
            if(!(id in qaControl.msgs[lang])) {
                lackingMessages.push('falta el mensaje "'+id+'" en "'+lang+'" (generado en el test "'+generatedWarningIds[id]+'")');
            }
        });
    });
    expect(lackingMessages).to.eql([]);
});

function stripScoring(warnArray) {
    for(var w=0; w<warnArray.length; ++w) {
        if('scoring' in warnArray[w]) {
            delete warnArray[w]['scoring'];
        }
    }
    return warnArray;
}

function stripNotices(warnArray) {
    for(var w=0; w<warnArray.length; ++w) {
        if('scoring' in warnArray[w]) {
            if('notice' in warnArray[w]['scoring']) {
                warnArray.splice(w, 1);
            }
        }
    }
    return warnArray;
}

const WARNING_CANT_CONTINUE = {warning:'cant_continue'};
const WARNING_BAILING_CONTINUE = {warning:'bailing_could_be_more'};

/** @type {Fixture[]} */
var fixtures=[{
    base:'stable-project',
    test:'no_package_json',
    options: {scoring: true},
    change:function(info){
        delete info.files['package.json'];
    },
    expected:[
        { warning:'no_package_json',scoring:{fatal:1}},
        { warning:'cant_continue',scoring:{fatal:1}},
    ]
},{
    base:'stable-project',
    title:'no qa-control section in package.json (#2)',
    test:'no_qa_control_section_in_package_json',
    options:{scoring: true},
    change:function(info){
        delete info.packageJson['qa-control'];
        info.files['package.json'].content = "otro contenido";
    },
    expected: [{ warning: 'no_qa_control_section_in_package_json', scoring:{fatal:1} } ]
},{
    base:'stable-project',
    test:'lack_of_mandatory_section_1',
    options:{bail:true},
    change:function(info){
        delete info.packageJson['qa-control']['run-in'];
        delete info.packageJson['qa-control']['type'];
    },
    expected:[
        { warning:'lack_of_mandatory_section_1',params:['run-in']},
        { warning:'lack_of_mandatory_section_1',params:['type']},
        WARNING_BAILING_CONTINUE
    ]
},{
    base:'stable-project',
    title:'lack of mandatory files (#6)',
    test:'lack_of_mandatory_file_1',
    change:function(info){
        //delete info.files['README.md']; // si saco este salta no_multilang_section_in_1
        delete info.files['LEEME.md'];
        delete info.files['.gitignore'];
        delete info.files['LICENSE'];
        delete info.files['appveyor.yml'];
        info.packageJson['qa-control']["test-appveyor"]=false;
    },
    expected:[
        { warning:'lack_of_mandatory_file_1',params:['LEEME.md']},
        { warning:'lack_of_mandatory_file_1',params:['.gitignore']},
        { warning:'lack_of_mandatory_file_1',params:['LICENSE']},
        WARNING_CANT_CONTINUE
    ]
},{
    base:'stable-project',
    title:'lack of mandatory files v2',
    test:'lack_of_mandatory_file_v2_1',
    change:function(info){
        //delete info.files['README.md']; // si saco este salta no_multilang_section_in_1
        delete info.files['LEEME.md'];
        delete info.files['.gitignore'];
        delete info.files['LICENSE'];
    },
    expected:[
        { warning:'lack_of_mandatory_file_1',params:['LEEME.md']},
        { warning:'lack_of_mandatory_file_1',params:['.gitignore']},
        { warning:'lack_of_mandatory_file_1',params:['LICENSE']},
        WARNING_CANT_CONTINUE
    ]
},{
    base:'stable-project',
    test:'invalid_value_1_in_parameter_2_valid_values_3',
    change:function(info){
        info.packageJson['qa-control']['run-in']='invalid-run-in-for-test';
    },
    expected:[
        {
            warning:'invalid_value_1_in_parameter_2_valid_values_3',
            params:['invalid-run-in-for-test','run-in','server, both, client']
        },
        WARNING_CANT_CONTINUE
    ]
},{
    base:'stable-project',
    title:'no "multilang" section in main doc LEEME.md (#7)',
    test:'no_multilang_section_in_1',
    change:function(info){
        info.files['LEEME.md'].content = info.files['LEEME.md'].content.replace('multilang v0','');
    },
    expected:[ { warning:'no_multilang_section_in_1', params:['LEEME.md'] } ]
},{
    base:'stable-project',
    title:'README.md (multilang) not sinchronized (#7)',
    test:'readme_multilang_not_sincronized_with_file_1',
    change:function(info){
        info.files['README.md'].content = info.files['README.md'].content.replace('the description','');
    },
    expected:[
        {warning:'readme_multilang_not_sincronized_with_file_1', params:['README.md']}
    ]
},{
    base:'stable-project',
    title:'no "qa-control" section in "codenautas" project (#21)',
    test:'no_qa_control_section_in_codenautas_project',
    options: {scoring: true},
    change:function(info){
        delete info.packageJson['qa-control'];
    },
    expected:[{warning:'no_qa_control_section_in_codenautas_project', scoring:{fatal:1}}]
},{
    base:'stable-project',
    title:'cucardas marker must exist in README.md (#8)',
    test:'lack_of_cucarda_marker_in_readme',
    change:function(info){
        info.files['LEEME.md'].content = info.files['LEEME.md'].content.replace('<!-- cucardas -->','');
    },
    expected:[
        { warning:'lack_of_cucarda_marker_in_readme' },
        // Modificar LEEME.md hace que multilang genere distinto README.md
        { warning:'readme_multilang_not_sincronized_with_file_1', params:['README.md']}
    ]
},{
    base:'stable-project',
    title:'missing mandatory cucardas in README.md (#8)',
    test:'lack_of_mandatory_cucarda_1',
    change:function(info){
        var readme=info.files['LEEME.md'].content;
        info.files['LEEME.md'].content = readme.replace('![npm-version]','')
                                                .replace('![downloads]','');
    },
    expected:[
        { warning:'lack_of_mandatory_cucarda_1',params:['npm-version']},
        { warning:'lack_of_mandatory_cucarda_1',params:['downloads']},
        { warning:'readme_multilang_not_sincronized_with_file_1', params:['README.md']}
    ]
},{
    base:'stable-project',
    title:'missing applicable cucardas in README.md create warnings (#8)',
    test:'lack_of_mandatory_cucarda_1',
    change:function(info){
        var readme=info.files['LEEME.md'].content;
        info.files['LEEME.md'].content = readme.replace('![designing]','')
                                                .replace('![extending]','')
                                                .replace('![windows]','')
                                                .replace('![coverage]','')
                                                .replace('![climate]','');
    },
    expected:[
        { warning:'lack_of_mandatory_cucarda_1',params:['windows']},
        { warning:'lack_of_mandatory_cucarda_1',params:['coverage']},
        { warning:'readme_multilang_not_sincronized_with_file_1', params:['README.md'] }
    ]
},{
    base:'stable-project',
    title:'wrong format in mandatory cucardas in README.md (#8)',
    test:'wrong_format_in_cucarda_1',
    change:function(info){
        var readme=info.files['LEEME.md'].content;
        info.files['LEEME.md'].content = readme.replace('![npm-version](https://img.shields.io/npm','![npm-version](https://HHHimg.shields.io/npm')
                                                .replace('[![downloads](https://img.shields.io/npm/','[![downloads](https://im__shields.io/npm/');
        delete info.packageJson['qa-control']["coverage"];
    },
    expected:[
        { warning:'wrong_format_in_cucarda_1',params:['npm-version']},
        { warning:'wrong_format_in_cucarda_1',params:['downloads']},
        { warning:'wrong_format_in_cucarda_1',params:['coverage']},
        { warning:'readme_multilang_not_sincronized_with_file_1', params:['README.md']}
    ]
},{
    base:'stable-project',
    title:'lack of mandatory lines in .gitignore (#10)',
    test:'lack_of_mandatory_line_1_in_file_2',
    change:function(info){
        info.files['.gitignore'].content = info.files['.gitignore'].content.replace('local-*','').replace('*-local.*','');
    },
    expected:[
        { warning:'lack_of_mandatory_line_1_in_file_2',params:['local-*', '.gitignore']},
        { warning:'lack_of_mandatory_line_1_in_file_2',params:['*-local.*', '.gitignore']}
    ]
},{
    base:'stable-project',
    title:'must respect customs (#12)',
    test:'file_1_does_not_match_custom_2',
    change:function(info){
        info.files['simple.js'].content =
            info.files['simple.js'].content.replace('Path.sep===','Path.sep==')
                                           .replace('eid(id){ return document.getElementById(id); }','eid(elId){ return document.getElementById(elId); }');
    },
    expected:[
        { warning:'file_1_does_not_match_custom_2',params:['simple.js', 'funtion_eid']},
        { warning:'file_1_does_not_match_custom_2',params:['simple.js', 'var_winos']}
    ]
},{
    base:'stable-project',
    title:'must soften strings to match customs (#12)',
    test:'file_1_does_not_match_custom_2',
    change:function(info){
        info.files['simple.js'].content =
            info.files['simple.js'].content.replace("var Path = require('path');","var path= require('path');");
    },
    expected:[
        { warning:'file_1_does_not_match_custom_2',params:['simple.js', 'var_path']},
    ]
},{
    base:'stable-project',
    test:'repository_name_not_found',
    change:function(info){
        info.packageJson.repository = "sourcenauta/other/the-project";
    },
    expected:[
        { warning:'repository_name_not_found'},
        { warning: "invalid_repository_section_in_package_json"},
        WARNING_CANT_CONTINUE
    ]
},{
    base:'stable-project',
    title:'must warn the use of non best-promise\'s Promises (#13)',
    test:'using_normal_promise_in_file_1',
    change:function(info){
        info.files['simple.js'].content =
            info.files['simple.js'].content =
                "var Promise = require('promise');\n\n" + info.files['simple.js'].content;
    },
    expected:[
        { warning:'using_normal_promise_in_file_1',params:['simple.js']},
    ]
},{
    base:'stable-project',
    title:'must warn the use of non best-promise\'s Promises for every file (#13)',
    test:'using_normal_promise_in_file_1',
    change:function(info){
        info.files['simple.js'].content += '\n\nvar promise = require("rsvp");\n\n';
        info.files['stable-project.js'].content += '\n\nvar Promise = require("q");\n\n';

    },
    expected:[
        { warning:'using_normal_promise_in_file_1',params:['simple.js']},
        { warning:'using_normal_promise_in_file_1',params:['stable-project.js']},
    ]
},{
    base:'stable-project-main-in-subdir',
    title:'must warn if package.json main file does not exists (#22)',
    test:'lack_of_mandatory_file_1',
    change:function(info){
        info.packageJson.main = 'bin/nonexistent.js';
    },
    expected:[
        { warning:'packagejson_main_file_1_does_not_exists',params:['bin/nonexistent.js']}
    ]
},{
    base:'stable-project',
    title:'lack of repository section in package json (#28)',
    test:'lack_of_repository_section_in_package_json',
    change:function(info){
        delete info['packageJson']['repository'];
    },
    expected:[
        { warning: 'lack_of_repository_section_in_package_json' },
        { warning: 'invalid_repository_section_in_package_json' },
        WARNING_CANT_CONTINUE]
},{
    base:'stable-project',
    title:'invalid repository section in package json (repo changed)',
    test:'invalid_repository_section_in_package_json_repo_changed',
    options: {bail:true},
    change:function(info){
        info['packageJson']['repository'] = info['packageJson']['repository'].replace('stable-project', 'another-proyect');
    },
    expected:[
        { warning:'invalid_repository_section_in_package_json' },
        WARNING_CANT_CONTINUE
    ]
},{
    base:'stable-project',
    title:'lack of mandatory lines in .gitignore should not abort (#30)',
    test:'lack_of_mandatory_line_1_in_file_2',
    change:function(info){
        info.files['.gitignore'].content = info.files['.gitignore'].content.replace('local-*','').replace('*-local.*','');
    },
    expected:[
        { warning:'lack_of_mandatory_line_1_in_file_2',params:['local-*', '.gitignore']},
        { warning:'lack_of_mandatory_line_1_in_file_2',params:['*-local.*', '.gitignore']}
    ]
},{
    base:'stable-project',
    title:'lack of optionally mandatory files',
    test:'lack_of_mandatory_file_1',
    change:function(info){
        delete info.files['appveyor.yml'];
    },
    expected:[
        { warning:'lack_of_mandatory_file_1',params:['appveyor.yml']},
        WARNING_CANT_CONTINUE
    ]
},{
    base:'stable-project',
    title:'appveyor.yml must match qa-control template',
    test:'appveyor_yml_differs',
    change:function(info){
        info.files['appveyor.yml'].content = info.files['appveyor.yml'].content + '\n# linea que difiere del template\n';
    },
    expected:[
        { warning:'appveyor_yml_differs' }
    ]
},{
    base:'stable-project',
    title:'appveyor.yml does not compare the "# custom:" blocks (at any indentation)',
    test:'appveyor_yml_differs',
    change:function(info){
        info.files['appveyor.yml'].content = info.files['appveyor.yml'].content
            .replace('  - npm ci', '  - npm ci\n  # custom:\n  - echo hola\n\n  - echo chau')
            + '# custom:\nbefore_test:\n  - echo hola\n';
    },
    expected:[]
},{
    base:'stable-project',
    title:'appveyor.yml compares the lines that follow a "# custom:" block with less indentation',
    test:'appveyor_yml_differs',
    change:function(info){
        info.files['appveyor.yml'].content = info.files['appveyor.yml'].content
            .replace('  - npm ci', '  - npm ci\n  # custom:\n  - echo hola\nextra_key: 1');
    },
    expected:[
        { warning:'appveyor_yml_differs' }
    ]
},{
    base:'stable-project',
    title:'the file of a start script of the form "node file" must exist',
    test:'start_script_file_1_not_found',
    change:function(info){
        info.packageJson.scripts.start = 'node example/server.js';
    },
    expected:[
        { warning:'start_script_file_1_not_found', params:['example/server.js'] }
    ]
},{
    base:'stable-project',
    title:'a start script of the form "node file" with an existing file (with or without .js)',
    test:'start_script_file_1_not_found',
    change:function(info){
        info.packageJson.scripts.start = 'node simple --port 3000';
    },
    expected:[]
},{
    base:'stable-project',
    title:'a start script that is not of the form "node file" is not controlled',
    test:'start_script_file_1_not_found',
    change:function(info){
        info.packageJson.scripts.start = 'server4test';
    },
    expected:[]
},{
    base:'stable-project',
    title:'must handle repository as an object (#34)',
    test:'lack_of_mandatory_file_1',
    change:function(info){
        info['packageJson']['repository'] = { "type": "git", "url": "codenautas/stable-project" };
    },
    expected:[]
},{
    base:'stable-project',
    title:'must handle repository with github prefix (#34)',
    test:'lack_of_mandatory_file_1',
    change:function(info){
        info['packageJson']['repository'] = { "type": "git", "url": "https://github.com/codenautas/stable-project" };
    },
    expected:[]
},{
    base:'stable-project',
    title:'must reject invalid version numbers in "dependencies" section (#38)',
    test:'invalid_dependency_version_number_format_in_dep_1',
    change:function(info){
        info.packageJson.dependencies['pg'] = "~4.4.";
        info.packageJson.dependencies['promise'] = ">=7.0.";
    },
    expected:[
        { warning:'invalid_dependency_version_number_format_in_dep_1',params:['pg'] },
        { warning:'invalid_dependency_version_number_format_in_dep_1',params:['promise'] }
    ]
},{
    base:'stable-project-v0.1.4',
    title:'must reject files without correct "use strict" (#43)',
    test:'wrong_use_strict_spelling_in_file_1',
    change:function(info){
        info.files['simple.js'].content = info.files['simple.js'].content.replace('//USE_STRICT_MARK', '    "use spirit";');
    },
    expected:[
        { warning:'wrong_use_strict_spelling_in_file_1',params:['simple.js'] }
    ]
},{
    base:'stable-project-v0.1.4',
    title:'must accept strings in object definitions instead of generate "use strict" warning (#51)',
    test:'wrong_use_strict_spelling_in_file_1',
    change:function(info) {},
    expected:[]
},{
    base:'with-wrong-qa-control-version',
    test:'must-detect-GHA-issues',
    change:function(info) {},
    expected:[
        { warning: 'workflow_file_1_differs', params: [ 'build-and-test.yml' ] },
        { warning: 'lack_of_workflow_file_1', params: [ 'create-new-version.yml' ] },
        { warning: 'lack_of_workflow_file_1', params: [ 'publish.yml' ] },
        { warning: 'workflow_file_1_differs', params: [ 'qa-control.yml' ] }
    ]
},{
    base:'stable-project-last-version',
    title:'check for last version (0.2.0 para #52)',
    change:function(info){},
    expected:[]
},{
    base:'stable-project-last-version',
    title:'must detect missing "files" section in package.json (#60)',
    test:'lack_of_files_section_in_package_json',
    change:function(info){
        delete info.packageJson.files;
    }
},{
    base:'stable-project-last-version',
    title:'must detect ivalid "files" section in package.json (#60)',
    test:'invalid_files_section_in_package_json',
    change:function(info){
        //info.packageJson.files.push('.gitignore');
        info.packageJson.files.push('noexiste');
    }
},{
    base:'stable-project-last-version',
    title:'must permit empty "files" section in package.json (#62)',
    change:function(info){
        info.packageJson.files = [];
    },
    expected:[]
},{
    base:'stable-project-last-version',
    title:'must permit "~2.0.0-beta3" style of version declarations (#64)',
    change:function(info){
        info.packageJson.dependencies['pug'] = "~2.0.0-beta3";
    },
    expected:[]
},{
    base:'stable-project-v0.3.0',
    title:'check for last version (0.3.0)',
    change:function(info){},
    expected:[]
},{
    base:'stable-project-v0.3.0',
    title:'must reject eslintConfig in package.json (#65)',
    test:'unexpected_eslintconfig_section_in_package_json',
    change:function(info){
        info.packageJson['eslintConfig'] = {};
    }
},{
    base:'stable-project-v0.3.0',
    title:'must reject all lint sections in package.json (#65)',
    change:function(info){
        info.packageJson['eslintConfig'] = {};
    },
    expected:[
        { warning: 'unexpected_eslintconfig_section_in_package_json'}
    ]
},{
    base:'stable-project-v0.3.0',
    title:'lack of mandatory lint files (#65)',
    change:function(info){
        delete info.files['eslint.config.js'];
    },
    expected:[
        { warning:'lack_of_mandatory_file_1',params:['eslint.config.cjs']},
        WARNING_CANT_CONTINUE
    ]
},{
    base:'stable-project-v0.3.0',
    title:'non-recomended dependency (#68)',
    change:function(info){
        info.packageJson.dependencies['lodash'] = "4.17.1";
    },
    expected:[
        { warning: 'non_recomended_dependency_1_in_package_json', params:['lodash']}
    ]
},{
    base:'stable-project-v0.3.0',
    title:'non-recomended devDependencies (#68)',
    change:function(info){
        info.packageJson.devDependencies['best-promise'] = "1.0.0";
        info.packageJson.devDependencies['promise-plus'] = "1.0.0";
        info.packageJson.devDependencies['lodash'] = "4.17.1";
    },
    expected:[
        { warning: 'non_recomended_dependency_1_in_package_json', params:['best-promise']},
        { warning: 'non_recomended_dependency_1_in_package_json', params:['lodash']},
        { warning: 'non_recomended_dependency_1_in_package_json', params:['promise-plus']},
    ]
},{
    base:'stable-project-v0.3.0',
    title:'non-recomended all dependencies (#68)',
    change:function(info){
        info.packageJson.devDependencies['best-promise'] = "1.0.0";
        info.packageJson.dependencies['promise-plus'] = "1.0.0";
    },
    expected:[
        { warning: 'non_recomended_dependency_1_in_package_json', params:['best-promise']},
        { warning: 'non_recomended_dependency_1_in_package_json', params:['promise-plus']}
    ]
},{
    base:'stable-project-v0.3.0',
    title:'must reject jslint as devDependency (bundled in qa-control)',
    change:function(info){
        info.packageJson.devDependencies['jslint'] = "^10.0.0";
    },
    expected:[
        { warning: 'non_recomended_dependency_1_in_package_json', params:['jslint']}
    ]
},{
    base:'stable-project',
    title:'forbidden cucarda outdated-deps',
    change:function(info){
        var badge = '[![outdated-deps](https://img.shields.io/david/codenautas/stable-project.svg)](https://david-dm.org/codenautas/stable-project)';
        info.files['LEEME.md'].content = info.files['LEEME.md'].content.replace(
            '<!-- cucardas -->'+OS.EOL,
            '<!-- cucardas -->'+OS.EOL+badge+'\n'
        );
        info.files['README.md'].content = info.files['README.md'].content.replace(
            '[![npm-version]',
            badge+OS.EOL+'[![npm-version]'
        );
    },
    expected:[
        { warning:'forbidden_cucarda_1', params:['outdated-deps']}
    ]
},{
    base:'stable-project',
    title:'forbidden cucarda climate',
    change:function(info){
        var badge = '[![climate](https://api.codeclimate.com/v1/badges/codenautas/stable-project/maintainability)](https://codeclimate.com/github/codenautas/stable-project)';
        info.files['LEEME.md'].content = info.files['LEEME.md'].content.replace(
            '<!-- cucardas -->'+OS.EOL,
            '<!-- cucardas -->'+OS.EOL+badge+OS.EOL
        );
        info.files['README.md'].content = info.files['README.md'].content.replace(
            '[![npm-version]',
            badge+OS.EOL+'[![npm-version]'
        );
    },
    expected:[
        { warning:'forbidden_cucarda_1', params:['climate']}
    ]
},{
    base:'stable-project-v0.3.0',
    title:'minimum profile skips linters and lint config files',
    change:function(info){
        info.packageJson['qa-control']['profile'] = 'minimum';
        delete info.files['eslint.config.js'];
    },
    expected:[]
},{
    base:'stable-project-v0.3.0',
    title:'multilang:no skips LEEME.md requirement and multilang checks',
    change:function(info){
        info.packageJson['qa-control']['multilang'] = 'no';
        delete info.files['LEEME.md'];
    },
    expected:[]
}];


function cloneProject(info){
    return JSON.parse(JSON.stringify(info));
}

describe('qa-control', function(){
    describe('load project', function(){
        it('waits for config already readed', function(){
            return qaControl.loadProject('./test/fixtures/stable-project').then(function(info){
                expect(qaControl.configReady).to.ok();
            });
        });
        it('loads ok', function(){
            var projDir = './test/fixtures/stable-project';
            return qaControl.loadProject(projDir).then(function(info){
                expect(Object.keys(info)).to.eql([
                    'projectDir',
                    'files',
                    'packageJson',
                    'existingPaths'
                ]);
                expect(info.projectDir).to.eql(projDir);
                expect(Object.keys(info.files)).to.eql(['.gitignore','LEEME.md','LICENSE','README.md','appveyor.yml','eslint.config.js','package.json','simple.js','stable-project.js']);
                expect(info.files['package.json'].content).to.match(/^{\r?\n\s\s"name": "stable-project"/);
                expect(info.packageJson.name).to.be('stable-project');
                expect(info.packageJson["qa-control"]["run-in"]).to.eql("server");
                expect(info.packageJson["qa-control"]["test-appveyor"]).to.eql(true);
                expect(info.packageJson["qa-control"]["type"]).to.eql("lib");
                expect(info.packageJson["qa-control"]["coverage"]).to.eql(100);
                expect(info.files['LEEME.md'].content).to.match(/^<!--multilang v0 es:LEEME.md en:README.md -->/);
                expect(info.existingPaths).to.eql({'stable-project.js':'file', 'examples/use-examples.js':'file', 'simple.js':'file'});
            });
        });
        it('english and spanish have the same messages', function(){
            expect(Object.keys(qaControl.msgs.en).sort()).to.eql(Object.keys(qaControl.msgs.es).sort());
            expect(Object.keys(qaControl.cmdMsgs.en).sort()).to.eql(Object.keys(qaControl.cmdMsgs.es).sort());
        });
    });
    describe('test qa-control by fixtures', function(){
        var perfectProjects={};
        fixtures.forEach(function(fixture){
            var fixtureName='fixture '+(fixture.title ? fixture.title :fixture.test)+(fixture.scoring ?' (S)':'');
            if(fixture.skipped){
                it.skip(fixtureName, function(){});
                return;
            }
            it(fixtureName,function(){
                return Promise.resolve().then(function(){
                    if(!perfectProjects[fixture.base]){
                        return qaControl.loadProject('test/fixtures/'+fixture.base).then(function(info){
                            perfectProjects[fixture.base]=info;
                            return info;
                        });
                    }else{
                        return perfectProjects[fixture.base];
                    }
                }).then(function(info){
                    return cloneProject(info);
                }).then(function(clonedInfo){
                    fixture.change(clonedInfo);
                    // qaControl.verbose = true;
                    var options = fixture.options ?? {}
                    return qaControl.controlInfo(clonedInfo, options);
                }).then(function(warnings){
                    if(!fixture.expected){
                        fixture.expected=[{warning: /** @type {string} */ (fixture.test)}];
                        if(fixture.expectedParams){
                            /** @type {any} */ (fixture.expected).params=fixture.expectedParams;
                        }
                    }
                    if(! fixture.notices) { stripNotices(warnings); }
                    if(! fixture.options?.scoring) { stripScoring(warnings); }
                    //qaControl.stringizeWarnings(warnings, 'es').then(function(warns) { console.log(warns); });
                    expect(warnings).to.eql(fixture.expected);
                }).then(function() {
                    return fs.unlink(Path.normalize(perfectProjects[fixture.base].projectDir+'/cucardas.log'));
                }).catch(function(err) {
                    if(err.code !== 'ENOENT') { throw err; }
                });
            });
        });
    });
    describe('tests that abort on wrong input', function(){
        it('must fail if path is null', function(done){
            qaControl.controlProject(null).then(function(warns){
                done(warns);
            }).catch(function(err){
                expect(err).to.match(/null projectDir/);
                done();
            });
        });
        it('must fail if path does not exist', function(done){
            qaControl.controlProject('/non existent path/').then(function(info){
                done(info);
            }).catch(function(err){
                expect(err).to.match(/does not exists/);
                done();
            });
        });
        it('must fail if path is not a directory', function(done){
            qaControl.controlProject('./package.json').then(function(info){
                done(info);
            }).catch(function(err){
                expect(err).to.match(/is not a directory/);
                done();
            });
        });
    });
    describe('packageJson tests', function(){
        it('packageJson.main must be loaded from subdirectory', function(done){
            qaControl.loadProject('./test/fixtures/stable-project-main-in-subdir').then(function(info){
                expect(info['files']).to.have.key('bin/main.js');
                expect(info['files']['bin/main.js'].content).to.contain('stableProject');
                return qaControl.controlInfo(info);
            }).then(function(warns){
                expect(stripNotices(warns)).to.eql([]);
                done();
            }).catch(function(err) {
                console.log("mal", err);
                done(err);
            });
        });
        it('generate warnings but not exception when no exists package.json', function(){
            return qaControl.controlProject('./test/fixtures/without-package-json').then(function(warnings){
                expect(stripScoring(warnings)).to.eql([
                    {warning:'no_package_json'},
                    {warning:'no_qa_control_section_in_package_json'}
                ]);
            });
        });
       it('packageJson.main must default to index.js', function(){
            return qaControl.loadProject('./test/fixtures/stable-project-with-default-main').then(function(info){
                expect(info['files']).to.have.key('index.js');
                expect(info['files']['index.js'].content).to.contain('StableProject');
                return qaControl.controlInfo(info);
            }).then(function(warns){
                expect(stripNotices(warns)).to.eql([]);
            });
        });
       it('packageJson.main must gracefully fail if file does not exists (#37)', function(){
            return qaControl.loadProject('./test/fixtures/stable-project-with-inexistent-main').then(function(info){
                expect(info['files']).not.to.have.key('bin/nonexistent.js');
                return qaControl.controlInfo(info);
            }).then(function(warns){
                expect(stripScoring(stripNotices(warns))).to.eql([{warning:'packagejson_main_file_1_does_not_exists', params:['bin/nonexistent.js']}]);
            });
        });
    });
    describe('github_repository rule', function(){
        var stableInfo;
        before(function(){
            return qaControl.loadProject('./test/fixtures/stable-project').then(function(info){
                stableInfo = info;
            });
        });
        afterEach(function(){
            qaControl.repoIs = null;
        });
        it('skips check when repoIs is not set', function(){
            return qaControl.controlInfo(cloneProject(stableInfo)).then(function(warns){
                expect(stripNotices(stripScoring(warns))).to.eql([]);
            });
        });
        it('passes when repoIs matches package.json repository', function(){
            qaControl.repoIs = 'codenautas/stable-project';
            return qaControl.controlInfo(cloneProject(stableInfo)).then(function(warns){
                expect(stripNotices(stripScoring(warns))).to.eql([]);
            });
        });
        it('warns when repoIs does not match package.json repository', function(){
            qaControl.repoIs = 'codenautas/other-project';
            return qaControl.controlInfo(cloneProject(stableInfo)).then(function(warns){
                expect(stripNotices(stripScoring(warns))).to.eql([
                    {warning:'repository_does_not_match_1', params:['codenautas/other-project']}
                ]);
            });
        });
    });
    describe('integrity tests', function(){
        it('verify that qa-control.js only uses existent warning IDs (#24)', function(){
            return fs.readFile('./bin/qa-control.js', {encoding: 'utf8'}).then(function(content) {
                //console.log("con", content);
                var reWarn = /\bwarning\b\s*:\s*['"]([^'"]+)['"]/;
                var reIncompleteWarn = /\bwarning\b\s*:\s*$/;
                var numWarns=0;
                for(var msg in qaControl.msgs) {
                    if(msg !== "en") {
                        // no captura cosas raras, pero obtengo line-number
                        var lines = content.split('\n');
                        for(var ln=0; ln<lines.length; ++ln) {
                            var line = lines[ln];
                            var matches = reWarn.exec(line);
                            if(matches) {
                                var warn = matches[1];
                                //console.log(ln+1, ":", warn);
                                if(false === warn in qaControl.msgs[msg]) {
                                    console.log("Inexistent warning '"+warn+"' on line "+(ln+1));
                                    ++numWarns;
                                }
                            }
                            if(reIncompleteWarn.test(line)) {
                                console.log("Incomplete warning on line "+(ln+1));
                                ++numWarns;
                            }
                        }
                    }
                }
                if(numWarns) {
                    throw new Error('Tengo '+numWarns+' warnings');
                }
            });
        });
        function hasBOM(content) { return content.charCodeAt(0) === 0xFEFF; }
        it('verify that qa-control\'s core files don\'t have UTF-8 BOM (#33)', function(){
            var basePath='./bin';
            var filesWithBom = [];
            return fs.readdir(basePath).then(function(files) {
                return Promise.all(files.map(function(file){
                    var iFile = Path.normalize(basePath+'/'+file);
                    return Promise.resolve().then(function() {
                        return fs.stat(iFile);
                    }).then(function(stat) {
                        if(stat.isFile() /*&& iFile.match(/(.js)$/)*/) {
                            return fs.readFile(iFile, 'utf8').then(function(content){
                                if(hasBOM(content)) { filesWithBom.push(iFile); }
                            });
                        } else if(stat.isDirectory()) {
                            // solo leemos un nivel (si cambia hay que hacerlo recursivo)
                            return fs.readdir(iFile).then(function(files2) {
                                return Promise.all(files2.map(function(file2) {
                                    var sdFile = Path.normalize(iFile+'/'+file2);
                                    return fs.stat(sdFile).then(function(stat) {
                                        if(stat.isFile()) {
                                            return fs.readFile(sdFile, 'utf8').then(function(content) {
                                                if(hasBOM(content)) { filesWithBom.push(sdFile); }
                                            });
                                        }
                                    });
                                }));

                            });
                        }
                    });
                })).then(function() {
                    if(filesWithBom.length) {
                        console.log("FILES with BOM", filesWithBom);
                        throw new Error("ERROR: Have core files with BOM!");
                    }
                });
            });
        });
    });
    var path='./test/fixtures';
    fs.readdir(path).then(function(files){
        describe('cucardas (#9)', function(){
            files.forEach(function(file){
                if(file.match(/^cucardas-/i)){
                    it('test cucardas by '+file+' fixture',function(done){
                        var packageJson;
                        var warnings=false;
                        var cucardasOut=false;
                        var base = path+'/'+file;
                        fs.readJson(base+'/package.json').then(function(o){
                            packageJson=o;
                            return fs.readJson(base+'/warnings.json');
                        }).catch(function() {
                            return false;
                        }).then(function(o){
                            warnings=o;
                            return fs.exists(base+'/cucardas.out');
                        }).catch(function() {
                            return false;
                        }).then(function(o) {
                            cucardasOut = o;
                            if(cucardasOut) {
                                return fs.readFile(base+'/cucardas.out', {encoding: 'utf8'});
                            }
                            return o;
                        }).then(function(o) {
                            cucardasOut = o;
                            return fs.exists(base+'/LEEME.md');
                        }).then(function(readme) {
                            var project = qaControl.definition;
                            var cucardas = qaControl.definition.cucardas;
                            var check = project.rules.cucardas['checks'][0].warnings;
                            if(cucardasOut) {
                                var cucaContent = qaControl.generateCucardas(cucardas,packageJson);
                                // fs.writeFileSync('./'+file+'_cucardas.out', qaControl.fixEOL(cucardasOut));
                                // fs.writeFileSync('./'+file+'_cucardas.log', qaControl.fixEOL(cucaContent));
                                expect(qaControl.fixEOL(cucardasOut)).to.eql(qaControl.fixEOL(cucaContent));
                            }
                            if(warnings) {
                                return qaControl.loadProject(base).then(function(info) {
                                    //console.log("info", info);
                                    return check(info);
                                }).then(function(warns) {
                                    expect(stripScoring(stripNotices(warns))).to.eql(warnings);
                                    done();
                                });
                            }
                            done();
                        }).catch(function(err){ // OJO: este es el fixture sin warnings.json !!!
                           console.log(err.stack);
                           console.log("ERROR en DIR:", file);
                           done(err);
                        });
                    });
                }
            });
        });
    });
});

function generateWarningsArray(lang) {
    var warns = [];
    var messages = qaControl.msgs[lang];
    //console.log(messages);
    for(var msgName in messages) {
        var msg = messages[msgName];
        var warn = { warning:msgName };
        // los parámetros son los $N del texto, no los dígitos del código del warning
        var numParams = (msg.match(/\$\d+/g) || []).length;
        if(numParams) {
            var params = [];
            for(var p=0; p<numParams; ++p) {
                params.push('param'+(p+1));
            }
            warn['params'] = params;
        }
        warns.push(warn);
    }
    return warns;
}

describe('qa-control main', function(){
    describe('tests of warning output', function(){
        it('stringize warnings in lang "es"', function(done){
            qaControl.stringizeWarnings(generateWarningsArray('es'), 'es').then(function(warnStr){
                //console.log(warnStr);
                expect(warnStr).to.eql('la version es demasiado vieja\n'
                                      +'valor invalido "param1" para el parametro "param2" en la sección qa-control. Valores válidos: param3\n'
                                      +'falta el archivo obligatorio "param1"\n'
                                      +'falta la sección obligatoria "param1" en la sección qa-control\n'
                                      +'falta la sección "qa-control" en package.json y aparenta ser un proyecto codenautas\n'
                                      +'falta la sección multilang en el archivo param1\n'
                                      +'falta el archivo package.json\n'
                                      +'falta la sección qa-control en package.json\n'
                                      +'falta la sección "cucardas" en README.md\n'
                                      +'falta la cucarda oblicatoria param1\n'
                                      +'la cucarda "param1" tiene formato incorrecto\n'
                                      +'la cucarda "param1" no debe usarse en README.md\n'
                                      +'el bloque de cucardas difiere del esperado (orden, líneas sobrantes o formato)\n'
                                      +'falta node_modules: las dependencias no están instaladas\n'
                                      +'la dependencia "param1" no está instalada en node_modules\n'
                                      +'dependencias vulnerables: param1\n'
                                      +'falta el archivo de resultados de npm audit "param1"\n'
                                      +'nivel de npm audit inválido "param1"\n'
                                      +'no hay resultados de npm audit en la sección "param1"\n'
                                      +'falta la linea obligatoria param1 en el archivo param2\n'
                                      +'param1 no respeta la custombre param2\n'
                                      +'packageJson.repository no tiene el formato /{[-a-zA-Z0-9_.]+}/[-a-zA-Z0-9_.]+/\n'
                                      +'se han usado Promise(s) normales en "param1"\n'
                                      +'no existe el archivo "main" (param1) declarado en package.json\n'
                                      +'el archivo "param1" tiene errores de ESLint\n'
                                      +'el archivo "param1" tiene warnings de ESLint\n'
                                      +'no se pudo correr ESLint, verifique la extensión del archivo de configuración\n'
                                      +'no se pudo correr ESLint: no está instalado el módulo "param1" que usa la configuración (¿falta npm install?)\n'
                                      +'la configuración de ESLint no analiza el archivo TypeScript "param1"\n'
                                      +'falta typescript-eslint en devDependencies para analizar los archivos TypeScript\n'
                                      +'typescript-eslint necesita TypeScript 6: "typescript" debe ser el alias a @typescript/typescript6 y TypeScript 7 va en "@typescript/native"\n'
                                      +'README.md no esta sincronizado con "param1" para multilang\n'
                                      +'Falta la sección "repository" en package.json\n'
                                      +'La sección "repository" en package.json es inválida\n'
                                      +'el repositorio no coincide con el esperado "param1"\n'
                                      +'El formato del numero de version es incorrecto en "param1"\n'
                                      +'"use strict" está mal escrito en "param1"\n'
                                      +'Falta la sección "files" en package.json\n'
                                      +'La sección "files" en package.json es inválida\n'
                                      +'El archivo "param1" en la sección "files" de package.json es un archivo .dot\n'
                                      +'la sección eslintConfig no debe estar en package.json\n'
                                      +'Las versiones de ECMAScript utilizadas en package.json son incorrectas\n'
                                      +'Dependencia no recomendada "param1" en package.json\n'
                                      +'falta el archivo de workflow "param1"\n'
                                      +'el archivo de workflow "param1" difiere del template de qa-control\n'
                                      +'el archivo appveyor.yml difiere del template de qa-control\n'
                                      +'qa-control debe estar en devDependencies\n'
                                      +'La versión de qa-control en devDependencies es "param1" pero se esperaba "param2"\n'
                                      +'Falta el script "test-ci" en package.json\n'
                                      +'no corresponde "qa-control.sonar" en un proyecto privado\n'
                                      +'el proyecto no se publica: no corresponde el workflow "param1"\n'
                                      +'el workflow "param1" no es uno de los workflows de qa-control\n'
                                      +'el archivo "param1" es de una herramienta que ya no se usa\n'
                                      +'no existe el archivo "param1" del script start\n'
                                      +'el archivo "param1" del script start es generado (está en el .gitignore) y no se encontró su fuente\n'
                                      +'la clave "param1" de la sección qa-control del package.json es obsoleta\n'
                                      +'clave desconocida "param1" en la sección qa-control del package.json\n'
                                      +'la clave "param1" de qa-control.gha no es un parámetro "with:" de ningún workflow\n'
                                      +'entrada inválida param1 en qa-control.silenced (debe ser un código de warning o un array [código, parámetros...])\n'
                                      +'no se puede continuar el control hasta corregir los problemas anteriores\n'
                                      +'¡Qué --bail(e)! Podrían haber más problemas, correr de nuevo después de corregir estos\n');
                done();
            }).catch(done);
        });
        it('stringize warnings in lang "en"', function(done){
            qaControl.stringizeWarnings(generateWarningsArray('en'), 'en').then(function(warnStr){
                //console.log(warnStr);
                expect(warnStr).to.eql('the version is too old\n'
                                       +'invalid value "param1" for parameter "param2" in the qa-control section. Valid values: param3\n'
                                       +'lack of mandatory file "param1"\n'
                                       +'lack of "qa-control" section in package.json and it looks like a codenautas project\n'
                                       +'lack of multilang section in file param1\n'
                                       +'lack of package.json file\n'
                                       +'lack of qa-control section in package.json\n'
                                       +'lack of "cucardas" section in README.md\n'
                                       +'lack of mandatory cucarda param1\n'
                                       +'the cucarda "param1" has a wrong format\n'
                                       +'the cucarda "param1" must not be used in README.md\n'
                                       +'the cucardas block differs from the expected one (order, extra lines or format)\n'
                                       +'lack of node_modules: the dependencies are not installed\n'
                                       +'the dependency "param1" is not installed in node_modules\n'
                                       +'vulnerable dependencies: param1\n'
                                       +'lack of the npm audit results file "param1"\n'
                                       +'invalid npm audit level "param1"\n'
                                       +'there are no npm audit results in the section "param1"\n'
                                       +'lack of mandatory line param1 in file param2\n'
                                       +'param1 does not match the custom param2\n'
                                       +'normal Promise(s) used in "param1"\n'
                                       +'the "main" file (param1) declared in package.json does not exist\n'
                                       +'the file "param1" has ESLint errors\n'
                                       +'the file "param1" has ESLint warnings\n'
                                       +'README.md is not synchronized with "param1" for multilang\n'
                                       +'lack of "repository" section in package.json\n'
                                       +'the "repository" section in package.json is invalid\n'
                                       +'the repository does not match the expected "param1"\n'
                                       +'wrong version number format in "param1"\n'
                                       +'"use strict" is misspelled in "param1"\n'
                                       +'lack of "files" section in package.json\n'
                                       +'the "files" section in package.json is invalid\n'
                                       +'the file "param1" in the "files" section of package.json is a .dot file\n'
                                       +'the eslintConfig section must not be in package.json\n'
                                       +'the ECMAScript versions used in package.json are incorrect\n'
                                       +'non recommended dependency "param1" in package.json\n'
                                       +'lack of workflow file "param1"\n'
                                       +'the workflow file "param1" differs from the qa-control template\n'
                                       +'the appveyor.yml file differs from the qa-control template\n'
                                       +'cannot continue checking until the previous issues are fixed\n'
                                       +'lack of mandatory section "param1" in qa-control section of package.json\n'
                                       +'packageJson.repository must be in format /{[-a-zA-Z0-9_.]+}/[-a-zA-Z0-9_.]+/\n'
                                       +'qa-control must be in devDependencies\n'
                                       +'qa-control version in devDependencies is "param1" but expected "param2"\n'
                                       +'lack of test-ci script in package.json\n'
                                       +'could not run ESLint, check the configuration file extension\n'
                                       +'could not run ESLint: the module "param1" used by the configuration is not installed (lack of npm install?)\n'
                                       +'the ESLint configuration does not analyze the TypeScript file "param1"\n'
                                       +'typescript-eslint must be in devDependencies to analyze the TypeScript files\n'
                                       +'typescript-eslint needs TypeScript 6: "typescript" must be the alias to @typescript/typescript6 and TypeScript 7 goes in "@typescript/native"\n'
                                       +'"qa-control.sonar" does not apply in a private project\n'
                                       +'the project is not published: workflow "param1" does not apply\n'
                                       +'the workflow "param1" is not one of the qa-control workflows\n'
                                       +'the file "param1" belongs to a tool that is no longer used\n'
                                       +'the file "param1" of the start script does not exist\n'
                                       +'the file "param1" of the start script is generated (it is in the .gitignore) and its source was not found\n'
                                       +'the key "param1" in the qa-control section of package.json is obsolete\n'
                                       +'unknown key "param1" in the qa-control section of package.json\n'
                                       +'the key "param1" of qa-control.gha is not a "with:" parameter of any workflow\n'
                                       +'invalid entry param1 in qa-control.silenced (must be a warning code or an array [code, params...])\n'
                                       +'--bail(ing)! There could be more issues\n');
                done();
            }).catch(done);
        });
        it('takes the parameters from the $N in the text, not from the digits of the code', function(){
            return qaControl.stringizeWarnings([{warning:'typescript_7_without_typescript6_alias'}], 'en').then(function(warnStr){
                expect(warnStr).to.eql(qaControl.msgs.en.typescript_7_without_typescript6_alias+'\n');
            });
        });
        it('leaves the $N visible when the warning does not have that parameter', function(){
            return qaControl.stringizeWarnings([{warning:'lack_of_mandatory_line_1_in_file_2', params:['local-*']}], 'en').then(function(warnStr){
                expect(warnStr).to.eql('lack of mandatory line local-* in file $2\n');
            });
        });
        it('completes with english the messages that another language does not have', function(){
            qaControl.msgs.xx = {no_package_json: 'xx no package.json'};
            return qaControl.stringizeWarnings([{warning:'no_package_json'}, {warning:'lack_of_mandatory_file_1', params:['LICENSE']}], 'xx').then(function(warnStr){
                expect(warnStr).to.eql('xx no package.json\nlack of mandatory file "LICENSE"\n');
            }).finally(function(){
                delete qaControl.msgs.xx;
            });
        });
    });
});

describe('qa-control --fix', function(){
    var qaWorkflowsDir = Path.join(__dirname, '../.github/workflows');
    // Las carpetas/archivos de prueba cuelgan de la raíz prefijados con "local-"
    // (ignorados por .gitignore). No se borran en afterEach: si un test falla,
    // queda lo generado para poder inspeccionarlo.
    var localBase = Path.join(__dirname, '..', 'local-test-fix-mode');
    // copia el fixture junto con los workflows de qa-control (para que solo difiera lo que
    // cambia changePkg en el package.json) y devuelve el directorio temporal
    function prepareWithWorkflows(name, changePkg){
        var tempDir = Path.join(localBase, name);
        fs.removeSync(tempDir);
        fs.copySync(Path.join(__dirname, 'fixtures', 'with-wrong-qa-control-version'), tempDir);
        fs.copySync(qaWorkflowsDir, Path.join(tempDir, '.github/workflows'));
        var pkgPath = Path.join(tempDir, 'package.json');
        var pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        changePkg(pkg);
        fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2)+'\n', 'utf8');
        return tempDir;
    }
    describe('compareContent (never writes)', function(){
        var noWritePath = Path.join(localBase, 'must-not-be-written.txt');
        beforeEach(function(){
            qaControl.fixMode = false;
            qaControl.verbose = false;
            fs.ensureDirSync(localBase);
            fs.removeSync(noWritePath);
        });
        it('returns true when obtained and expected are equal', function(){
            expect(qaControl.compareContent('hello\n', 'hello\n', 'eq')).to.be(true);
            expect(fs.existsSync(noWritePath)).to.be(false);
        });
        it('returns true when they differ only in EOL', function(){
            expect(qaControl.compareContent('a\r\nb\r\n', 'a\nb\n', 'eol')).to.be(true);
            expect(fs.existsSync(noWritePath)).to.be(false);
        });
        it('returns false and does not write when content differs, even in fix mode', function(){
            qaControl.fixMode = true;
            expect(qaControl.compareContent('obtained content', 'expected content', 'diff')).to.be(false);
            expect(fs.existsSync(noWritePath)).to.be(false);
        });
    });
    describe('controlProject in fix mode', function(){
        var tempDir;
        function prepare(name){
            tempDir = Path.join(localBase, name);
            fs.removeSync(tempDir);
            fs.copySync(Path.join(__dirname, 'fixtures', 'with-wrong-qa-control-version'), tempDir);
        }
        afterEach(function(){
            qaControl.fixMode = false;
        });
        function sameAsTemplate(fileName){
            var projContent = fs.readFileSync(Path.join(tempDir, '.github/workflows', fileName), 'utf8');
            var qaContent = fs.readFileSync(Path.join(qaWorkflowsDir, fileName), 'utf8');
            return qaControl.fixEOL(projContent) === qaControl.fixEOL(qaContent);
        }
        it('fixes differing workflow files and creates missing ones', function(){
            prepare('fixes-differing-and-missing');
            return qaControl.controlProject(tempDir, {fix:true}).then(function(){
                expect(sameAsTemplate('build-and-test.yml')).to.be(true);
                expect(sameAsTemplate('qa-control.yml')).to.be(true);
                expect(fs.existsSync(Path.join(tempDir, '.github/workflows/publish.yml'))).to.be(true);
                expect(sameAsTemplate('publish.yml')).to.be(true);
            });
        });
        it('leaves no workflow warnings after fixing', function(){
            prepare('no-warnings-after-fix');
            return qaControl.controlProject(tempDir, {fix:true}).then(function(){
                return qaControl.controlProject(tempDir, {});
            }).then(function(warnings){
                var workflowWarnings = warnings.filter(function(w){
                    return w.warning === 'workflow_file_1_differs' || w.warning === 'lack_of_workflow_file_1';
                });
                expect(workflowWarnings).to.eql([]);
            });
        });
        it('fixes a broken cucarda in the main doc and syncs README in a following run', function(){
            prepare('fixes-cucardas');
            var leemePath = Path.join(tempDir, 'LEEME.md');
            var readmePath = Path.join(tempDir, 'README.md');
            // rompo el formato de la cucarda npm-version solo en el documento principal
            var broken = fs.readFileSync(leemePath, 'utf8').replace('npm/v/stable-project.svg', 'npm/v/stable-project-BROKEN.svg');
            fs.writeFileSync(leemePath, broken, 'utf8');
            return qaControl.controlProject(tempDir, {fix:true}).then(function(){
                // la detección no corrige: multilang comparó contra el LEEME.md todavía roto,
                // así que README.md se sincroniza recién en la corrida siguiente
                expect(fs.readFileSync(leemePath, 'utf8')).to.contain('npm/v/stable-project.svg');
                expect(fs.readFileSync(leemePath, 'utf8')).to.not.contain('BROKEN');
                return qaControl.controlProject(tempDir, {fix:true});
            }).then(function(){
                expect(fs.readFileSync(readmePath, 'utf8')).to.contain('npm/v/stable-project.svg');
                expect(fs.readFileSync(readmePath, 'utf8')).to.not.contain('BROKEN');
                return qaControl.controlProject(tempDir, {});
            }).then(function(warnings){
                var cucardaWarnings = warnings.filter(function(w){
                    return w.warning === 'wrong_format_in_cucarda_1' ||
                        w.warning === 'lack_of_mandatory_cucarda_1' ||
                        w.warning === 'forbidden_cucarda_1' ||
                        w.warning === 'lack_of_cucarda_marker_in_readme';
                });
                expect(cucardaWarnings).to.eql([]);
            });
        });
        it('fixes appveyor.yml when it does not have "# custom:" blocks', function(){
            prepare('fixes-appveyor');
            var appveyorPath = Path.join(tempDir, 'appveyor.yml');
            var qaAppveyor = fs.readFileSync(Path.join(__dirname, '..', 'appveyor.yml'), 'utf8');
            fs.writeFileSync(appveyorPath, qaAppveyor.replace('npm ci', 'npm install'), 'utf8');
            return qaControl.controlProject(tempDir, {fix:true}).then(function(){
                expect(qaControl.fixEOL(fs.readFileSync(appveyorPath, 'utf8'))).to.eql(qaControl.fixEOL(qaAppveyor));
            });
        });
        it('does not fix appveyor.yml when it has "# custom:" blocks', function(){
            prepare('does-not-fix-appveyor-custom');
            var appveyorPath = Path.join(tempDir, 'appveyor.yml');
            var qaAppveyor = fs.readFileSync(Path.join(__dirname, '..', 'appveyor.yml'), 'utf8');
            var broken = qaAppveyor.replace('npm ci', 'npm install') + '# custom:\nbefore_test:\n  - echo hola\n';
            fs.writeFileSync(appveyorPath, broken, 'utf8');
            return qaControl.controlProject(tempDir, {fix:true}).then(function(warnings){
                expect(fs.readFileSync(appveyorPath, 'utf8')).to.eql(broken);
                expect(warnings.filter(function(w){ return w.warning === 'appveyor_yml_differs'; }).length).to.eql(1);
            });
        });
        it('creates appveyor.yml from the qa-control template when missing', function(){
            prepare('creates-appveyor');
            fs.removeSync(Path.join(tempDir, 'appveyor.yml'));
            return qaControl.controlProject(tempDir, {fix:true}).then(function(){
                var created = fs.readFileSync(Path.join(tempDir, 'appveyor.yml'), 'utf8');
                var qaAppveyor = fs.readFileSync(Path.join(__dirname, '..', 'appveyor.yml'), 'utf8');
                expect(qaControl.fixEOL(created)).to.eql(qaControl.fixEOL(qaAppveyor));
                return qaControl.controlProject(tempDir, {});
            }).then(function(warnings){
                var appveyorWarnings = warnings.filter(function(w){
                    return w.warning === 'appveyor_yml_differs' ||
                        w.warning === 'lack_of_mandatory_file_1' && w.params && w.params[0] === 'appveyor.yml';
                });
                expect(appveyorWarnings).to.eql([]);
            });
        });
        it('creates eslint.config.cjs from the qa-control template when missing', function(){
            prepare('creates-eslint-config');
            fs.removeSync(Path.join(tempDir, 'eslint.config.js'));
            return qaControl.controlProject(tempDir, {fix:true}).then(function(){
                var created = fs.readFileSync(Path.join(tempDir, 'eslint.config.cjs'), 'utf8');
                var qaTemplate = fs.readFileSync(Path.join(__dirname, '..', 'bin/init-template/eslint.config.cjs'), 'utf8');
                expect(qaControl.fixEOL(created)).to.eql(qaControl.fixEOL(qaTemplate));
                return qaControl.controlProject(tempDir, {});
            }).then(function(warnings){
                var lintConfigWarnings = warnings.filter(function(w){
                    return w.warning === 'lack_of_mandatory_file_1' && w.params && w.params[0] === 'eslint.config.js';
                });
                expect(lintConfigWarnings).to.eql([]);
            });
        });
    });
    describe('qa-control.gha as an object', function(){
        var tempDir;
        function prepare(name, gha){
            // parto de los workflows del propio qa-control para que solo difiera lo sobrescrito
            tempDir = prepareWithWorkflows(name, function(pkg){ pkg['qa-control'].gha = gha; });
        }
        function workflowLine(fileName, key){
            var content = fs.readFileSync(Path.join(tempDir, '.github/workflows', fileName), 'utf8');
            var match = new RegExp('^[ \\t]*'+key+'[ \\t]*:.*$', 'm').exec(content);
            return match && match[0].trim();
        }
        afterEach(function(){
            qaControl.fixMode = false;
        });
        it('an empty object behaves like "all": the workflows are still controlled', function(){
            prepare('gha-empty-object', {});
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                var workflowWarnings = warnings.filter(function(w){
                    return w.warning === 'workflow_file_1_differs' || w.warning === 'lack_of_workflow_file_1';
                });
                expect(workflowWarnings).to.eql([]);
            });
        });
        it('node_version replaces the line in every workflow that declares it', function(){
            prepare('gha-node-version', {node_version:'22'});
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                var differing = warnings.filter(function(w){ return w.warning === 'workflow_file_1_differs'; })
                                        .map(function(w){ return w.params[0]; });
                expect(differing).to.eql(['create-new-version.yml', 'publish.yml']);
                return qaControl.controlProject(tempDir, {fix:true});
            }).then(function(){
                expect(workflowLine('publish.yml', 'node_version')).to.eql("node_version: '22'");
                expect(workflowLine('create-new-version.yml', 'node_version')).to.eql("node_version: '22'");
                return qaControl.controlProject(tempDir, {});
            }).then(function(warnings){
                expect(warnings.filter(function(w){ return w.warning === 'workflow_file_1_differs'; })).to.eql([]);
            });
        });
        it('writes booleans without quotes and only where the key exists', function(){
            prepare('gha-skip-tests', {skip_tests:true});
            return qaControl.controlProject(tempDir, {fix:true}).then(function(){
                expect(workflowLine('build-and-test.yml', 'skip_tests')).to.eql("skip_tests: true");
                // no se agrega la clave a los workflows que no la declaran
                expect(workflowLine('publish.yml', 'skip_tests')).to.be(null);
                return qaControl.controlProject(tempDir, {});
            }).then(function(warnings){
                expect(warnings.filter(function(w){ return w.warning === 'workflow_file_1_differs'; })).to.eql([]);
            });
        });
        it('reports a key that is not a "with:" parameter of any workflow', function(){
            prepare('gha-unknown-key', {'skip-tests-until-date':'2026-12-31'});
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                expect(stripScoring(warnings.filter(function(w){ return w.warning.indexOf('workflow') !== -1 || w.warning === 'unknown_key_1_in_qa_control_gha'; })))
                    .to.eql([{warning:'unknown_key_1_in_qa_control_gha', params:['skip-tests-until-date']}]);
            });
        });
        it('does not replace keys outside the "with:" sections', function(){
            prepare('gha-outside-with', {name:'otro'});
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                expect(stripScoring(warnings.filter(function(w){ return w.warning.indexOf('workflow') !== -1 || w.warning === 'unknown_key_1_in_qa_control_gha'; })))
                    .to.eql([{warning:'unknown_key_1_in_qa_control_gha', params:['name']}]);
            });
        });
    });
    describe('unexpected workflows', function(){
        var tempDir;
        function prepare(name, changePkg){
            tempDir = prepareWithWorkflows(name, changePkg);
            fs.writeFileSync(Path.join(tempDir, '.github/workflows/deploy.yml'), 'name: deploy\n', 'utf8');
            fs.writeFileSync(Path.join(tempDir, '.github/workflows/publish-manual.yml'), 'name: Publish (manual)\n', 'utf8');
        }
        function unexpectedWorkflows(warnings){
            return warnings.filter(function(w){ return w.warning === 'unexpected_workflow_file_1'; })
                           .map(function(w){ return w.params[0]; });
        }
        afterEach(function(){
            qaControl.fixMode = false;
            qaControl.deletes = 'ask';
        });
        it('reports the workflows that do not come from qa-control', function(){
            prepare('unexpected-workflows', function(){});
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                expect(unexpectedWorkflows(warnings)).to.eql(['deploy.yml', 'publish-manual.yml']);
            });
        });
        it('deletes them only with --deletes=yes', function(){
            prepare('unexpected-workflows-deletes', function(){});
            var deployPath = Path.join(tempDir, '.github/workflows/deploy.yml');
            return qaControl.controlProject(tempDir, {fix:true, deletes:'no'}).then(function(){
                expect(fs.existsSync(deployPath)).to.be(true);
                return qaControl.controlProject(tempDir, {fix:true, deletes:'yes'});
            }).then(function(warnings){
                expect(fs.existsSync(deployPath)).to.be(false);
                expect(fs.existsSync(Path.join(tempDir, '.github/workflows/publish-manual.yml'))).to.be(false);
                expect(fs.existsSync(Path.join(tempDir, '.github/workflows/build-and-test.yml'))).to.be(true);
                expect(unexpectedWorkflows(warnings)).to.eql([]);
            });
        });
        it('silences only the workflow named in the silenced entry', function(){
            prepare('unexpected-workflows-silenced', function(pkg){
                pkg['qa-control'].silenced = (pkg['qa-control'].silenced || []).concat([['unexpected_workflow_file_1', 'deploy.yml']]);
            });
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                expect(unexpectedWorkflows(warnings)).to.eql(['publish-manual.yml']);
            });
        });
    });
    describe('appveyor.yml with PostgreSQL (qa-control.gha.postgres)', function(){
        var tempDir;
        var qaAppveyor = fs.readFileSync(Path.join(__dirname, '..', 'appveyor.yml'), 'utf8');
        var qaSufix = fs.readFileSync(Path.join(__dirname, '..', 'appveyor-postgres-sufix.yml'), 'utf8');
        function prepare(name, appveyorContent){
            tempDir = prepareWithWorkflows(name, function(pkg){ pkg['qa-control'].gha = {postgres:'lts'}; });
            if(appveyorContent == null){
                fs.removeSync(Path.join(tempDir, 'appveyor.yml'));
            }else{
                fs.writeFileSync(Path.join(tempDir, 'appveyor.yml'), appveyorContent, 'utf8');
            }
        }
        function appveyorWarnings(warnings){
            return warnings.filter(function(w){
                return w.warning === 'appveyor_yml_differs' ||
                    w.warning === 'lack_of_mandatory_file_1' && w.params && w.params[0] === 'appveyor.yml';
            }).map(function(w){ return w.warning; });
        }
        afterEach(function(){
            qaControl.fixMode = false;
        });
        it('requires the PostgreSQL suffix after the template', function(){
            prepare('appveyor-postgres-lack', qaAppveyor);
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                expect(appveyorWarnings(warnings)).to.eql(['appveyor_yml_differs']);
            });
        });
        it('accepts the template and the suffix with a "# custom:" block of the project', function(){
            prepare('appveyor-postgres-ok', qaAppveyor + qaSufix + '  # custom:\n  - set TRAVIS=appveyor\n');
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                expect(appveyorWarnings(warnings)).to.eql([]);
            });
        });
        it('fixes it adding the suffix', function(){
            prepare('appveyor-postgres-fix', qaAppveyor);
            return qaControl.controlProject(tempDir, {fix:true}).then(function(warnings){
                expect(appveyorWarnings(warnings)).to.eql([]);
                var fixed = fs.readFileSync(Path.join(tempDir, 'appveyor.yml'), 'utf8');
                expect(qaControl.fixEOL(fixed)).to.eql(qaControl.fixEOL(qaAppveyor + qaSufix));
            });
        });
        it('creates it with the suffix when it is missing', function(){
            prepare('appveyor-postgres-create', null);
            return qaControl.controlProject(tempDir, {fix:true}).then(function(warnings){
                expect(appveyorWarnings(warnings)).to.eql([]);
                var created = fs.readFileSync(Path.join(tempDir, 'appveyor.yml'), 'utf8');
                expect(qaControl.fixEOL(created)).to.eql(qaControl.fixEOL(qaAppveyor + qaSufix));
            });
        });
    });
    describe('obsolete files', function(){
        var tempDir;
        var obsoleteFiles = ['.codeclimate.yml', '.travis.yml', '.jshintrc', '.jslintrc', '.eslintrc.yml', 'travis-test-config.yaml'];
        function prepare(name){
            tempDir = prepareWithWorkflows(name, function(){});
            obsoleteFiles.forEach(function(fileName){
                fs.writeFileSync(Path.join(tempDir, fileName), 'obsolete\n', 'utf8');
            });
        }
        function obsoleteReported(warnings){
            return warnings.filter(function(w){ return w.warning === 'obsolete_file_1'; })
                           .map(function(w){ return w.params[0]; });
        }
        afterEach(function(){
            qaControl.fixMode = false;
            qaControl.deletes = 'ask';
        });
        it('reports the files of tools that are no longer used', function(){
            prepare('obsolete-files');
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                expect(obsoleteReported(warnings)).to.eql(obsoleteFiles);
            });
        });
        it('deletes them only with --deletes=yes', function(){
            prepare('obsolete-files-deletes');
            return qaControl.controlProject(tempDir, {fix:true, deletes:'no'}).then(function(){
                obsoleteFiles.forEach(function(fileName){
                    expect(fs.existsSync(Path.join(tempDir, fileName))).to.be(true);
                });
                return qaControl.controlProject(tempDir, {fix:true, deletes:'yes'});
            }).then(function(warnings){
                obsoleteFiles.forEach(function(fileName){
                    expect(fs.existsSync(Path.join(tempDir, fileName))).to.be(false);
                });
                expect(obsoleteReported(warnings)).to.eql([]);
            });
        });
    });
    describe('qa-control-local.md', function(){
        var qaBadge = function(name){
            return '[![qa-control](https://github.com/codenautas/'+name+'/actions/workflows/qa-control.yml/badge.svg)](https://github.com/codenautas/'+name+'/actions/workflows/qa-control.yml)';
        };
        var npmBadge = '[![npm-version](https://img.shields.io/npm/v/with-qa.svg)](https://npmjs.org/package/with-qa)';
        function installPackage(dir, packageJson, readme){
            fs.outputFileSync(Path.join(dir, 'package.json'), JSON.stringify(packageJson, null, 2), 'utf8');
            if(readme != null) { fs.outputFileSync(Path.join(dir, 'README.md'), readme, 'utf8'); }
        }
        // with-qa (directa, con bloque de cucardas) -> deep-qa (anidada en with-qa)
        // plain (directa, sin qa-control, cucardas sin bloque) -> via-plain (sin cucardas) -> other-qa (instalada arriba)
        // missing (directa, no instalada)
        // devDependencies: dev-direct (sin qa-control) -> dev-deep-qa y via-plain; with-qa (ya está en las dependencies);
        // dev-missing (no instalada)
        function prepare(name, options){
            var opts = options || {};
            var tempDir = prepareWithWorkflows(name, function(pkg){
                pkg.dependencies = opts.dependencies || {'with-qa':'^1.0.0', 'plain':'^1.0.0', 'missing':'^1.0.0'};
                pkg.devDependencies = opts.devDependencies || {'dev-direct':'^1.0.0', 'with-qa':'^1.0.0', 'dev-missing':'^1.0.0'};
            });
            if(opts.withoutNodeModules) { return tempDir; }
            var modules = Path.join(tempDir, 'node_modules');
            installPackage(Path.join(modules, 'with-qa'),
                {name:'with-qa', version:'1.0.0', repository:'codenautas/with-qa', dependencies:{'deep-qa':'^1.0.0'}},
                '# with-qa\n\n<!-- cucardas -->\n'+npmBadge+'\n'+qaBadge('with-qa')+'\n\n[![other](https://x/o.svg)](https://x/o)\n');
            installPackage(Path.join(modules, 'with-qa', 'node_modules', 'deep-qa'),
                {name:'deep-qa', version:'1.0.0', repository:{url:'git+https://github.com/codenautas/deep-qa.git'}},
                qaBadge('deep-qa')+'\n');
            installPackage(Path.join(modules, 'plain'),
                {name:'plain', version:'1.0.0', repository:{url:'git+https://gitlab.com/someone/plain.git'}, dependencies:{'via-plain':'^1.0.0'}},
                '# plain\n\nIntro text.\n\n[![a](https://x/a.svg)](https://x/a) [![b](https://x/b.svg)](https://x/b)\n[![c](https://x/c.svg)](https://x/c)\n\nMore text [![later](https://x/l.svg)](https://x/l)\n');
            installPackage(Path.join(modules, 'via-plain'),
                {name:'via-plain', version:'1.0.0', dependencies:{'other-qa':'^1.0.0'}},
                '# via-plain\n');
            installPackage(Path.join(modules, 'other-qa'),
                {name:'other-qa', version:'1.0.0', repository:'codenautas/other-qa'},
                '# other-qa\n\n'+qaBadge('other-qa')+'\n');
            installPackage(Path.join(modules, 'dev-direct'),
                {name:'dev-direct', version:'1.0.0', dependencies:{'dev-deep-qa':'^1.0.0', 'via-plain':'^1.0.0'}},
                '# dev-direct\n\n[![d](https://x/d.svg)](https://x/d)\n');
            installPackage(Path.join(modules, 'dev-deep-qa'),
                {name:'dev-deep-qa', version:'1.0.0', repository:'codenautas/dev-deep-qa'},
                '# dev-deep-qa\n\n'+qaBadge('dev-deep-qa')+'\n');
            return tempDir;
        }
        // las cucardas propias son los renglones del bloque de cucardas del LEEME.md del fixture
        function ownCucardas(tempDir){
            var lines = fs.readFileSync(Path.join(tempDir, 'LEEME.md'), 'utf8').split(/\r?\n/);
            var start = lines.indexOf('<!-- cucardas -->');
            var end = lines.indexOf('', start);
            return lines.slice(start+1, end).join(' ');
        }
        function resultsGrid(conventions, audit){
            return '### Results\n\n| Control | Status |\n| --- | :---: |\n'
                +(audit ? '| vulnerable dependencies (npm audit, level '+audit.level+') | '+audit.result+' |\n' : '')
                +'| dev conventions (qa-control) | '+conventions+' |\n';
        }
        function heading(tempDir, conventions, audit){
            return '# stable-project\n\n'+ownCucardas(tempDir)+'\n\n'+resultsGrid(conventions, audit);
        }
        var dependenciesSections =
            '\n## Dependencies under qa-control\n\n| package | badges |\n|---|---|\n'
            +'| [deep-qa](https://github.com/codenautas/deep-qa) | '+qaBadge('deep-qa')+' |\n'
            +'| [other-qa](https://github.com/codenautas/other-qa) | '+qaBadge('other-qa')+' |\n'
            +'| [with-qa](https://github.com/codenautas/with-qa) | '+npmBadge+' '+qaBadge('with-qa')+' |\n'
            +'\n## Direct dependencies out of qa-control\n\n| package | badges |\n|---|---|\n'
            +'| [plain](https://gitlab.com/someone/plain) | [![a](https://x/a.svg)](https://x/a) [![b](https://x/b.svg)](https://x/b) [![c](https://x/c.svg)](https://x/c) |\n'
            +'\n## Dev dependencies\n\n| package | badges |\n|---|---|\n'
            +'| [dev-deep-qa](https://github.com/codenautas/dev-deep-qa) | '+qaBadge('dev-deep-qa')+' |\n'
            +'| [dev-direct](https://www.npmjs.com/package/dev-direct) | [![d](https://x/d.svg)](https://x/d) |\n'
            +'| [dev-missing](https://www.npmjs.com/package/dev-missing) | not installed |\n';
        function localMdPath(tempDir){
            return Path.join(tempDir, 'qa-control-local.md');
        }
        function dependencyWarnings(warnings){
            return stripScoring(warnings.filter(function(w){ return w.warning === 'dependency_1_not_installed' || w.warning === 'lack_of_node_modules'; }));
        }
        afterEach(function(){
            qaControl.fixMode = false;
        });
        it('generates the content from the own cucardas and the installed dependencies', function(){
            var tempDir = prepare('local-md-generate');
            return qaControl.loadProject(tempDir).then(function(info){
                var generated = qaControl.generateQaControlLocalMd(info, []);
                expect(generated.content).to.eql(heading(tempDir, 'success')+dependenciesSections);
                expect(generated.notInstalled).to.eql(['missing']);
                expect(generated.lackOfNodeModules).to.be(false);
            });
        });
        it('a run writes qa-control-local.md and reports the dependencies not installed', function(){
            var tempDir = prepare('local-md-write');
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                expect(fs.readFileSync(localMdPath(tempDir), 'utf8')).to.eql(qaControl.fixEOL(heading(tempDir, 'failure')+dependenciesSections));
                expect(dependencyWarnings(warnings)).to.eql([{warning:'dependency_1_not_installed', params:['missing']}]);
            });
        });
        it('a run with --fix also writes qa-control-local.md', function(){
            var tempDir = prepare('local-md-write-fix');
            return qaControl.controlProject(tempDir, {fix:true, deletes:'no'}).then(function(){
                expect(fs.readFileSync(localMdPath(tempDir), 'utf8')).to.eql(qaControl.fixEOL(heading(tempDir, 'failure')+dependenciesSections));
            });
        });
        it('without node_modules reports it and does not write qa-control-local.md', function(){
            var tempDir = prepare('local-md-without-node-modules', {withoutNodeModules:true});
            var rule = qaControl.definition.rules.qa_control_local_md.checks[0].warnings;
            return qaControl.loadProject(tempDir).then(function(info){
                expect(dependencyWarnings(rule(info))).to.eql([{warning:'lack_of_node_modules'}]);
                return qaControl.controlProject(tempDir, {});
            }).then(function(){
                expect(fs.existsSync(localMdPath(tempDir))).to.be(false);
            });
        });
        it('reads the cucardas written with Markdown references', function(){
            var readme = '# refs\n\n'
                +'[![NPM Version][npm-version-image]][npm-url]\n'
                +'[![CI](https://x/ci.svg)][ci-url]\n\n'
                +'Text.\n\n'
                +'[npm-version-image]: https://badgen.net/npm/v/refs\n'
                +'[npm-url]: https://npmjs.org/package/refs\n'
                +'[CI-URL]: <https://x/ci>\n';
            expect(qaControl.cucardasOfReadme(readme)).to.eql([
                '[![NPM Version](https://badgen.net/npm/v/refs)](https://npmjs.org/package/refs)',
                '[![CI](https://x/ci.svg)](https://x/ci)'
            ]);
        });
        it('does not take a logo as a cucarda', function(){
            var readme = '# logo\n\n[![Logo](https://x/logo.png)](https://x)\n\nText.\n\n[![b](https://img.shields.io/npm/v/b)](https://x/b)\n';
            expect(qaControl.cucardasOfReadme(readme)).to.eql(['[![b](https://img.shields.io/npm/v/b)](https://x/b)']);
        });
        it('leaves out a cucarda whose reference has no definition', function(){
            var readme = '# refs\n\n'
                +'[![NPM Version][npm-version-image]][npm-url]\n\n'
                +'[npm-version-image]: https://badgen.net/npm/v/refs\n';
            expect(qaControl.cucardasOfReadme(readme)).to.eql([]);
        });
        it('a project without dependencies writes qa-control-local.md without node_modules', function(){
            var tempDir = prepare('local-md-without-dependencies', {dependencies:{}, devDependencies:{}, withoutNodeModules:true});
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                expect(fs.readFileSync(localMdPath(tempDir), 'utf8')).to.eql(qaControl.fixEOL(heading(tempDir, 'failure')));
                expect(dependencyWarnings(warnings)).to.eql([]);
            });
        });
        describe('npm audit (--in-ci)', function(){
            function auditJson(counts){
                return JSON.stringify({auditReportVersion:2, vulnerabilities:{}, metadata:{
                    vulnerabilities:Object.assign({info:0, low:0, moderate:0, high:0, critical:0}, counts)
                }}, null, 2)+'\n';
            }
            // como lo escribe el workflow: un renglón marcador por sección; una sección null no se escribe
            function writeAuditResults(tempDir, sections){
                var content = '';
                if(sections.level != null) { content += '{"section": "audit-level", "value": "'+sections.level+'"}\n'; }
                if(sections.prod != null) { content += '{"section": "audit-prod"}\n'+sections.prod; }
                if(sections.all != null) { content += '{"section": "audit-all"}\n'+sections.all; }
                fs.writeFileSync(Path.join(tempDir, 'local-audit-results.txt'), content, 'utf8');
            }
            function testAuditText(prod, all, expected){
                return function(){
                    expect(qaControl.npmAuditText(Object.assign({info:0, low:0, moderate:0, high:0, critical:0}, prod),
                        Object.assign({info:0, low:0, moderate:0, high:0, critical:0}, all))).to.eql(expected);
                };
            }
            function testAuditRule(opts){
                return function(){
                    var tempDir = prepare(opts.name, {dependencies:{}, devDependencies:{}, withoutNodeModules:true});
                    if(opts.sections) { writeAuditResults(tempDir, opts.sections); }
                    qaControl.inCi = opts.inCi !== false;
                    var rule = qaControl.definition.rules.npm_audit.checks[0].warnings;
                    return qaControl.loadProject(tempDir).then(function(info){
                        expect(stripScoring(rule(info))).to.eql(opts.expected);
                    });
                };
            }
            afterEach(function(){
                qaControl.inCi = false;
            });
            it('text without vulnerabilities', testAuditText({}, {}, '0 vulnerabilities'));
            it('text with one severity', testAuditText({moderate:7}, {moderate:7}, '7 moderate severity vulnerabilities'));
            it('text with one vulnerability', testAuditText({high:1}, {high:1}, '1 high severity vulnerability'));
            it('text with several severities', testAuditText({low:2, moderate:3, high:9, critical:2}, {low:2, moderate:3, high:9, critical:2},
                '16 vulnerabilities (2 low, 3 moderate, 9 high, 2 critical)'));
            it('text with more severe vulnerabilities in dev', testAuditText({low:1, moderate:2}, {low:4, moderate:6, high:9, critical:2},
                '3 vulnerabilities (1 low, 2 moderate); dev adds 9 high, 2 critical'));
            it('text with vulnerabilities only in dev', testAuditText({}, {moderate:2}, '0 vulnerabilities; dev adds 2 moderate'));
            it('text without more severe vulnerabilities in dev', testAuditText({high:1}, {low:5, high:3}, '1 high severity vulnerability'));
            it('out of the CI the rule does not read the npm audit results', testAuditRule({
                name:'audit-out-of-ci', inCi:false, expected:[]
            }));
            it('in the CI the npm audit results file must exist', testAuditRule({
                name:'audit-without-file',
                expected:[{warning:'lack_of_npm_audit_results_file_1', params:['local-audit-results.txt']}]
            }));
            it('in the CI each section must have npm audit results', testAuditRule({
                name:'audit-without-results', sections:{level:'high', prod:auditJson({}), all:'{\n  "error": {"code": "ENOAUDIT"}\n}\n'},
                expected:[{warning:'npm_audit_results_not_available_in_section_1', params:['audit-all']}]
            }));
            it('in the CI the audit level must be valid', testAuditRule({
                name:'audit-invalid-level', sections:{level:'severe', prod:auditJson({}), all:auditJson({})},
                expected:[{warning:'invalid_npm_audit_level_1', params:['severe']}]
            }));
            it('in the CI the audit level must exist', testAuditRule({
                name:'audit-without-level', sections:{prod:auditJson({}), all:auditJson({})},
                expected:[{warning:'invalid_npm_audit_level_1', params:['null']}]
            }));
            it('production vulnerabilities of the level are a warning', testAuditRule({
                name:'audit-level-reached', sections:{level:'high', prod:auditJson({low:1, high:2}), all:auditJson({low:1, high:2, critical:1})},
                expected:[{warning:'vulnerable_dependencies_1', params:['3 vulnerabilities (1 low, 2 high); dev adds 1 critical']}]
            }));
            it('production vulnerabilities under the level are not a warning', testAuditRule({
                name:'audit-under-level', sections:{level:'high', prod:auditJson({moderate:2}), all:auditJson({moderate:2, critical:1})},
                expected:[]
            }));
            it('the audit level comes from the results file', testAuditRule({
                name:'audit-other-level', sections:{level:'moderate', prod:auditJson({moderate:2}), all:auditJson({moderate:2})},
                expected:[{warning:'vulnerable_dependencies_1', params:['2 moderate severity vulnerabilities']}]
            }));
            it('in the CI qa-control-local.md has the npm audit result', function(){
                var tempDir = prepare('audit-local-md', {dependencies:{}, devDependencies:{}, withoutNodeModules:true});
                writeAuditResults(tempDir, {level:'high', prod:auditJson({critical:1}), all:auditJson({critical:1})});
                return qaControl.controlProject(tempDir, {inCi:true}).then(function(warnings){
                    // las vulnerabilidades no cortan el control de las convenciones (no hay cant_continue)
                    expect(stripScoring(warnings)).to.eql([
                        {warning:'vulnerable_dependencies_1', params:['1 critical severity vulnerability']},
                        {warning:'lack_of_qa_control_in_dev_dependencies'}
                    ]);
                    expect(fs.readFileSync(localMdPath(tempDir), 'utf8')).to.eql(
                        qaControl.fixEOL(heading(tempDir, 'failure', {level:'high', result:'failure: 1 critical severity vulnerability'}))
                    );
                });
            });
            it('in the CI qa-control-local.md tells when there are no npm audit results', function(){
                var tempDir = prepare('audit-local-md-without-results', {dependencies:{}, devDependencies:{}, withoutNodeModules:true});
                return qaControl.controlProject(tempDir, {inCi:true}).then(function(){
                    expect(fs.readFileSync(localMdPath(tempDir), 'utf8')).to.eql(
                        qaControl.fixEOL(heading(tempDir, 'failure', {level:'unknown', result:'npm audit gave no results'}))
                    );
                });
            });
            it('the annotation is written with any vulnerability, of production or dev', function(){
                var tempDir = prepare('audit-annotation', {dependencies:{}, devDependencies:{}, withoutNodeModules:true});
                writeAuditResults(tempDir, {level:'high', prod:auditJson({}), all:auditJson({low:1})});
                expect(qaControl.npmAuditAnnotation(tempDir)).to.eql('::warning title=Vulnerable dependencies::0 vulnerabilities; dev adds 1 low');
                writeAuditResults(tempDir, {level:'high', prod:auditJson({}), all:auditJson({})});
                expect(qaControl.npmAuditAnnotation(tempDir)).to.eql(null);
            });
        });
    });
    describe('ESLint errors and warnings', function(){
        it('silencing the warnings keeps reporting the errors', function(){
            var tempDir = prepareWithWorkflows('eslint-silenced-warnings', function(pkg){
                pkg['qa-control'].silenced = (pkg['qa-control'].silenced || []).concat(['eslint_warnings_in_file_1']);
            });
            var eslintFixture = Path.join(__dirname, 'fixtures', 'eslint-real-check');
            ['eslint.config.js', 'with-error.js', 'with-warning.js'].forEach(function(fileName){
                fs.copySync(Path.join(eslintFixture, fileName), Path.join(tempDir, fileName));
            });
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                expect(stripScoring(warnings.filter(function(w){ return /^eslint_/.test(w.warning); })))
                    .to.eql([{warning:'eslint_errors_in_file_1', params:['with-error.js']}]);
            });
        });
    });
    describe('keys of the qa-control section', function(){
        var tempDir;
        function warningsNamed(warnings, name){
            return warnings.filter(function(w){ return w.warning === name; })
                           .map(function(w){ return w.params && w.params[0]; });
        }
        afterEach(function(){
            qaControl.fixMode = false;
        });
        it('reports the obsolete keys and the fix removes all of them at once', function(){
            tempDir = prepareWithWorkflows('obsolete-qa-control-keys', function(pkg){
                pkg['qa-control'].stability = 'extending';
                pkg['qa-control'].ecmaVersion = 6;
                pkg['qa-control']['package-version'] = '0.3.0';
            });
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                expect(warningsNamed(warnings, 'obsolete_key_1_in_qa_control')).to.eql(['stability', 'ecmaVersion', 'package-version']);
                return qaControl.controlProject(tempDir, {fix:true});
            }).then(function(warnings){
                expect(warningsNamed(warnings, 'obsolete_key_1_in_qa_control')).to.eql([]);
                var qac = JSON.parse(fs.readFileSync(Path.join(tempDir, 'package.json'), 'utf8'))['qa-control'];
                expect(Object.keys(qac).filter(function(key){ return ['stability', 'ecmaVersion', 'package-version'].indexOf(key) !== -1; })).to.eql([]);
            });
        });
        it('reports an unknown key and the fix does not remove it', function(){
            tempDir = prepareWithWorkflows('unknown-qa-control-key', function(pkg){
                pkg['qa-control'].silence = ['lack_of_mandatory_file_1'];
            });
            var pkgPath = Path.join(tempDir, 'package.json');
            var before = fs.readFileSync(pkgPath, 'utf8');
            return qaControl.controlProject(tempDir, {fix:true}).then(function(warnings){
                expect(warningsNamed(warnings, 'unknown_key_1_in_qa_control')).to.eql(['silence']);
                expect(fs.readFileSync(pkgPath, 'utf8')).to.eql(before);
            });
        });
        it('accepts the valid keys', function(){
            tempDir = prepareWithWorkflows('valid-qa-control-keys', function(pkg){
                pkg['qa-control'].fileNameMainDoc = 'LEEME.md';
                pkg['qa-control'].multilang = 'si';
            });
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                expect(warningsNamed(warnings, 'unknown_key_1_in_qa_control')).to.eql([]);
                expect(warningsNamed(warnings, 'obsolete_key_1_in_qa_control')).to.eql([]);
            });
        });
        it('reports invalid entries in silenced', function(){
            tempDir = prepareWithWorkflows('invalid-silenced-entries', function(pkg){
                pkg['qa-control'].silenced = (pkg['qa-control'].silenced || []).concat([['unexpected_workflow_file_1', 'deploy.yml'], [], 7]);
            });
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                expect(warningsNamed(warnings, 'invalid_entry_1_in_qa_control_silenced')).to.eql(['[]', '7']);
            });
        });
    });
    describe('private and publishable projects', function(){
        var tempDir;
        function prepare(name, changePkg){
            tempDir = prepareWithWorkflows(name, changePkg);
        }
        function warningsNamed(warnings, name){
            return warnings.filter(function(w){ return w.warning === name; })
                           .map(function(w){ return w.params && w.params[0]; });
        }
        afterEach(function(){
            qaControl.fixMode = false;
            qaControl.deletes = 'ask';
        });
        it('forbids the publish workflows when the package is not published', function(){
            prepare('private-forbids-publish', function(pkg){ pkg.private = true; });
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                expect(warningsNamed(warnings, 'forbidden_workflow_file_1_in_non_publishable'))
                    .to.eql(['publish.yml']);
                // el workflow prohibido no se informa además como sobrante
                expect(warningsNamed(warnings, 'unexpected_workflow_file_1')).to.eql([]);
            });
        });
        it('keeps the publish workflows when a private source still publishes', function(){
            prepare('private-source-publishes', function(pkg){
                pkg.private = true;
                pkg['qa-control'].publish = {'private-source':true};
            });
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                expect(warningsNamed(warnings, 'forbidden_workflow_file_1_in_non_publishable')).to.eql([]);
            });
        });
        it('deletes the publish workflows only with --deletes=yes', function(){
            prepare('private-deletes', function(pkg){ pkg.private = true; });
            var publishPath = Path.join(tempDir, '.github/workflows/publish.yml');
            return qaControl.controlProject(tempDir, {fix:true, deletes:'no'}).then(function(){
                expect(fs.existsSync(publishPath)).to.be(true);
                return qaControl.controlProject(tempDir, {fix:true, deletes:'yes'});
            }).then(function(){
                expect(fs.existsSync(publishPath)).to.be(false);
                // los workflows que no son de publicación siguen estando
                expect(fs.existsSync(Path.join(tempDir, '.github/workflows/build-and-test.yml'))).to.be(true);
            });
        });
        it('reports qa-control.sonar in a private project and the fix removes the key', function(){
            prepare('private-sonar', function(pkg){
                pkg.private = true;
                pkg['qa-control'].sonar = true;
            });
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                expect(warningsNamed(warnings, 'sonar_in_private_package_json')).to.eql([undefined]);
                return qaControl.controlProject(tempDir, {fix:true, deletes:'no'});
            }).then(function(){
                var pkg = JSON.parse(fs.readFileSync(Path.join(tempDir, 'package.json'), 'utf8'));
                expect('sonar' in pkg['qa-control']).to.be(false);
            });
        });
        it('does not require repository in a private project', function(){
            prepare('private-no-repository', function(pkg){
                pkg.private = true;
                delete pkg.repository;
            });
            return qaControl.controlProject(tempDir, {}).then(function(warnings){
                expect(warningsNamed(warnings, 'lack_of_repository_section_in_package_json')).to.eql([]);
                expect(warningsNamed(warnings, 'invalid_repository_section_in_package_json')).to.eql([]);
            });
        });
    });
});

describe('qa-control coverage (group A)', function(){
    describe('main()', function(){
        var realWrite;
        beforeEach(function(){
            realWrite = process.stdout.write;
            process.stdout.write = function(){ return true; };
        });
        afterEach(function(){
            process.stdout.write = realWrite;
        });
        it('lists available languages with listLangs', function(){
            var captured = '';
            process.stdout.write = function(chunk){ captured += chunk; return true; };
            return qaControl.main({listLangs:true}).then(function(){
                process.stdout.write = realWrite;
                expect(captured).to.match(/\ben\b/);
                expect(captured).to.match(/\bes\b/);
            });
        });
        it('controls a project and returns the warnings string', function(){
            return qaControl.main({projectDir:'test/fixtures/stable-project-last-version'}).then(function(warnString){
                process.stdout.write = realWrite;
                expect(warnString).to.eql('');
            }).then(function(){
                return fs.unlink('test/fixtures/stable-project-last-version/cucardas.log').catch(function(err){
                    if(err.code !== 'ENOENT') { throw err; }
                });
            });
        });
    });
    describe('rule: files_in_package_json', function(){
        it('reports an invalid files section covering its different reasons', function(){
            var check = qaControl.definition.rules.files_in_package_json.checks[0].warnings;
            var info = /** @type {any} */ ({
                projectDir: 'test/fixtures/stable-project-last-version',
                files: {},
                existingPaths: {'package.json':'file', '.gitignore':'file', 'simple.js':'file'},
                packageJson: { files: ['package.json', '.gitignore', 'simple.js', 'nonexistent.txt'] }
            });
            expect(stripScoring(check(info))).to.eql([
                {warning:'dot_file_1_in_files_section', params:['.gitignore']},
                {warning:'invalid_files_section_in_package_json'}
            ]);
        });
    });
    describe('rule: qa_control_dev_dependency', function(){
        var check = qaControl.definition.rules.qa_control_dev_dependency.checks[0].warnings;
        /* eslint-disable-next-line global-require */
        var toolVersion = require('../package.json').version;
        it('warns when qa-control is missing in devDependencies', function(){
            var info = /** @type {any} */ ({ packageJson: { 'qa-control': { gha:'ci' }, devDependencies: {} } });
            expect(stripScoring(check(info))).to.eql([{warning:'lack_of_qa_control_in_dev_dependencies'}]);
        });
        it('warns when the qa-control devDependency version does not match', function(){
            var info = /** @type {any} */ ({ packageJson: { 'qa-control': { gha:'ci' }, devDependencies: { 'qa-control':'0.0.1' } } });
            expect(stripScoring(check(info))).to.eql([
                {warning:'qa_control_version_mismatch_in_dev_dependencies_1_expected_2', params:['0.0.1', '^'+toolVersion]}
            ]);
        });
        it('accepts a matching qa-control devDependency version', function(){
            var info = /** @type {any} */ ({ packageJson: { 'qa-control': { gha:'ci' }, devDependencies: { 'qa-control':'^'+toolVersion } } });
            expect(stripScoring(check(info))).to.eql([]);
        });
    });
    describe('main doc (qa-control.fileNameMainDoc)', function(){
        it('defaults to the one in the definition', function(){
            expect(qaControl.mainDoc(/** @type {any} */ ({'qa-control':{}}))).to.eql('LEEME.md');
        });
        it('uses the one declared in package.json', function(){
            var check = qaControl.definition.rules.no_multilang_section_in_1.checks[0].warnings;
            var info = /** @type {any} */ ({
                files: { 'README.md': {content:'# sin multilang\n'} },
                packageJson: { 'qa-control': { fileNameMainDoc:'README.md' } }
            });
            expect(stripScoring(check(info))).to.eql([{warning:'no_multilang_section_in_1', params:['README.md']}]);
        });
    });
    describe('rule: use_strict', function(){
        it('skips js files without loaded content', function(){
            var check = qaControl.definition.rules.use_strict.checks[0].warnings;
            var info = /** @type {any} */ ({ files: { 'x.js': {} } });
            expect(check(info)).to.eql([]);
        });
    });
    describe('generateCucardas', function(){
        it('generates cucardas for a prerelease (beta) version', function(){
            var packageJson = {
                name: 'qa-control',
                version: '1.0.0-beta.1',
                repository: 'codenautas/qa-control',
                'qa-control': {}
            };
            var out = qaControl.generateCucardas(qaControl.definition.cucardas, packageJson);
            expect(out).to.be.a('string');
            expect(out.length > 0).to.be(true);
        });
    });
});

describe('qa-control coverage (group B: verbose branches)', function(){
    var realLog, realErr, realWrite;
    beforeEach(function(){
        qaControl.verbose = true;
        qaControl.fixMode = false;
        realLog = console.log;
        realErr = console.error;
        realWrite = process.stdout.write;
        console.log = function(){};
        console.error = function(){};
        process.stdout.write = function(){ return true; };
    });
    afterEach(function(){
        console.log = realLog;
        console.error = realErr;
        process.stdout.write = realWrite;
        qaControl.verbose = false;
    });
    it('stringizeWarnings prefixes WARNING in verbose mode', function(){
        return qaControl.stringizeWarnings([{warning:'no_package_json'}], 'en').then(function(str){
            expect(str.indexOf('WARNING: ')).to.be(0);
        });
    });
    it('compareContent dumps obtained/expected files in verbose mode', function(){
        var id = 'group-b-verbose-dump';
        fs.removeSync('local-'+id+'.obtained.txt');
        fs.removeSync('local-'+id+'.expected.txt');
        var result = qaControl.compareContent('aaa', 'bbb', id, 'msg');
        expect(result).to.be(false);
        expect(fs.existsSync('local-'+id+'.obtained.txt')).to.be(true);
        expect(fs.existsSync('local-'+id+'.expected.txt')).to.be(true);
    });
    it('use_strict logs violation details in verbose mode', function(){
        var check = qaControl.definition.rules.use_strict.checks[0].warnings;
        var info = /** @type {any} */ ({ files: { 'a.js': { content: 'function f() {\n    "use spirit";\n}\n' } } });
        expect(stripScoring(check(info))).to.eql([{warning:'wrong_use_strict_spelling_in_file_1', params:['a.js']}]);
    });
    it('files_in_package_json logs invalid detail in verbose mode', function(){
        var check = qaControl.definition.rules.files_in_package_json.checks[0].warnings;
        var info = /** @type {any} */ ({ projectDir:'test/fixtures/stable-project-last-version', files:{}, existingPaths:{}, packageJson:{ files:['nonexistent.txt'] } });
        expect(stripScoring(check(info))).to.eql([{warning:'invalid_files_section_in_package_json'}]);
    });
    it('eslint logs details in verbose mode', function(){
        var check = qaControl.definition.rules.eslint.checks[0].warnings;
        return qaControl.loadProject('test/fixtures/eslint-real-check').then(function(info){
            return check(info);
        }).then(function(warns){
            warns = stripScoring(warns);
            var hasEslint = warns.some(function(w){ return w.warning==='eslint_errors_in_file_1' && w.params[0]==='with-error.js'; });
            expect(hasEslint).to.be(true);
        });
    });
});

describe('qa-control eslint rule (real ESLint runs)', function(){
    it('reports the same findings a real ESLint run would report, separating errors from warnings', function(){
        var check = qaControl.definition.rules.eslint.checks[0].warnings;
        return qaControl.loadProject('test/fixtures/eslint-real-check').then(function(info){
            return check(info);
        }).then(function(warns){
            expect(stripScoring(warns)).to.eql([
                {warning:'eslint_errors_in_file_1', params:['with-error.js']},
                {warning:'eslint_warnings_in_file_1', params:['with-warning.js']}
            ]);
        });
    });
    it('does not warn about files without ESLint issues', function(){
        var check = qaControl.definition.rules.eslint.checks[0].warnings;
        return qaControl.loadProject('test/fixtures/stable-project').then(function(info){
            return check(info);
        }).then(function(warns){
            expect(stripScoring(warns)).to.eql([]);
        });
    });
    it('skips linting entirely under the minimum profile', function(){
        var check = qaControl.definition.rules.eslint.checks[0].warnings;
        return qaControl.loadProject('test/fixtures/eslint-real-check').then(function(info){
            info.packageJson['qa-control'].profile = 'minimum';
            return check(info);
        }).then(function(warns){
            expect(stripScoring(warns)).to.eql([]);
        });
    });
    [
        {configName:'eslint.config.cjs', content:'"use strict";\nvar notInstalled = require("not-installed-module");\nmodule.exports = [notInstalled];\n'},
        {configName:'eslint.config.mjs', content:'import notInstalled from "not-installed-module";\nexport default [notInstalled];\n'}
    ].forEach(function(variant){
        it('reports the module that is not installed when '+variant.configName+' uses it', function(){
            var check = qaControl.definition.rules.eslint.checks[0].warnings;
            var tempDir = Path.join(__dirname, '..', 'local-test-fix-mode', 'eslint-lack-of-module');
            fs.removeSync(tempDir);
            fs.copySync(Path.join(__dirname, 'fixtures', 'eslint-real-check'), tempDir);
            fs.removeSync(Path.join(tempDir, 'eslint.config.js'));
            fs.writeFileSync(Path.join(tempDir, variant.configName), variant.content);
            return qaControl.loadProject(tempDir).then(function(info){
                return check(info);
            }).then(function(warns){
                fs.removeSync(tempDir);
                expect(stripScoring(warns)).to.eql([{warning:'eslint_could_not_run_lack_of_module_1', params:['not-installed-module']}]);
            });
        });
    });
});

describe('qa-control typescript_eslint rule', function(){
    var check = qaControl.definition.rules.typescript_eslint.checks[0].warnings;
    var localBase = Path.join(__dirname, '..', 'local-test-fix-mode');
    var jsTemplate = fs.readFileSync(Path.join(__dirname, '..', 'bin', 'init-template', 'eslint.config.cjs'), 'utf8');
    var qaDevDependencies = fs.readJsonSync(Path.join(__dirname, '..', 'package.json')).devDependencies;
    var NOT_ANALYZED = {warning:'eslint_does_not_analyze_ts_file_1', params:['src/one.ts']};
    // las carpetas se borran al terminar cada test: su eslint.config.cjs es el más cercano para sus archivos
    // (ESLint no aplica ahí los "ignores" de la raíz) y qa-control corrido sobre sí mismo las reportaría
    var tempDirs = [];
    afterEach(function(){
        tempDirs.forEach(function(tempDir){ fs.removeSync(tempDir); });
        tempDirs = [];
    });
    // copia el fixture y le agrega el eslint.config.cjs del template de JavaScript con los "ignores" indicados
    function prepare(name, ignores){
        var tempDir = Path.join(localBase, name);
        tempDirs.push(tempDir);
        fs.removeSync(tempDir);
        fs.copySync(Path.join(__dirname, 'fixtures', 'typescript-project'), tempDir);
        if(ignores != null) {
            fs.writeFileSync(Path.join(tempDir, 'eslint.config.cjs'), jsTemplate.replace(/^( *ignores:).*$/m, '$1 '+ignores));
        }
        return tempDir;
    }
    it('reports a .ts that the configuration does not analyze and --fix uses the TypeScript template', function(){
        var tempDir = prepare('ts-not-analyzed', '["dist/**", "local*/**"]');
        return qaControl.loadProject(tempDir).then(function(info){
            return Promise.resolve(check(info)).then(function(warns){
                // dist/generated.d.ts no se reporta: lo excluyen los "ignores"
                expect(stripScoring(warns)).to.eql([NOT_ANALYZED]);
                return qaControl.applyFixes(info, warns);
            });
        }).then(function(fixed){
            expect(fixed).to.be(1);
            var content = fs.readFileSync(Path.join(tempDir, 'eslint.config.cjs'), 'utf8');
            expect(content).to.contain('ignores: ["dist/**", "local*/**"]');
            expect(content).to.contain('const tseslint = require("typescript-eslint");');
            return qaControl.loadProject(tempDir);
        }).then(function(info){
            return Promise.resolve(check(info)).then(function(warns){
                expect(warns).to.eql([]);
                return qaControl.definition.rules.eslint.checks[0].warnings(info);
            });
        }).then(function(warns){
            // con el template de TypeScript, ESLint corre sobre los .ts y src/one.ts no tiene problemas
            expect(stripScoring(warns)).to.eql([]);
        });
    });
    it('the TypeScript template detects a floating promise', function(){
        var tempDir = prepare('ts-floating-promise', '["dist/**"]');
        fs.writeFileSync(Path.join(tempDir, 'src', 'two.ts'), 'import { one } from "./one";\nexport function two(): void {\n    one();\n}\n');
        return qaControl.loadProject(tempDir).then(function(info){
            return Promise.resolve(check(info)).then(function(warns){
                return qaControl.applyFixes(info, warns);
            });
        }).then(function(){
            return qaControl.loadProject(tempDir);
        }).then(function(info){
            return qaControl.definition.rules.eslint.checks[0].warnings(info);
        }).then(function(warns){
            expect(stripScoring(warns)).to.eql([{warning:'eslint_errors_in_file_1', params:['src/two.ts']}]);
        });
    });
    it('does not fix a configuration that differs from the template', function(){
        var tempDir = prepare('ts-own-config', '["dist/**"]');
        var configPath = Path.join(tempDir, 'eslint.config.cjs');
        fs.writeFileSync(configPath, fs.readFileSync(configPath, 'utf8').replace('"no-debugger": 2,', '"no-debugger": 1,'));
        return qaControl.loadProject(tempDir).then(function(info){
            return check(info);
        }).then(function(warns){
            expect(stripScoring(warns)).to.eql([NOT_ANALYZED]);
            expect(warns[0].fix).to.be(undefined);
        });
    });
    it('asks for typescript-eslint and the TypeScript 6 alias, and --fix writes both in package.json', function(){
        var tempDir = prepare('ts-package-json', '["dist/**"]');
        return qaControl.loadProject(tempDir).then(function(info){
            delete info.packageJson.devDependencies['typescript-eslint'];
            info.packageJson.devDependencies.typescript = '^7.0.2';
            return check(info);
        }).then(function(warns){
            expect(stripScoring(warns)).to.eql([
                {warning:'lack_of_typescript_eslint_in_dev_dependencies'},
                {warning:'typescript_7_without_typescript6_alias'},
                NOT_ANALYZED
            ]);
            // los dos warnings del package.json llevan el mismo fix, con los dos cambios
            expect(warns[0].fix).to.be(warns[1].fix);
            var devDependencies = JSON.parse(warns[0].fix.content).devDependencies;
            expect(devDependencies).to.eql({
                typescript: qaDevDependencies.typescript,
                'typescript-eslint': qaDevDependencies['typescript-eslint'],
                '@typescript/native': 'npm:typescript@^7.0.2'
            });
        });
    });
    it('accepts TypeScript 7 with the TypeScript 6 alias', function(){
        var tempDir = prepare('ts-with-alias', '["dist/**"]');
        return qaControl.loadProject(tempDir).then(function(info){
            info.packageJson.devDependencies.typescript = 'npm:@typescript/typescript6@^6.0.2';
            info.packageJson.devDependencies['@typescript/native'] = 'npm:typescript@^7.0.2';
            return check(info);
        }).then(function(warns){
            expect(stripScoring(warns)).to.eql([NOT_ANALYZED]);
        });
    });
    it('does not apply to projects without TypeScript', function(){
        var tempDir = prepare('ts-without-typescript', '["dist/**"]');
        return qaControl.loadProject(tempDir).then(function(info){
            delete info.packageJson.devDependencies.typescript;
            return check(info);
        }).then(function(warns){
            expect(warns).to.eql([]);
        });
    });
    it('--fix writes the TypeScript template when the configuration is missing', function(){
        var tempDir = prepare('ts-without-config', null);
        return qaControl.loadProject(tempDir).then(function(info){
            return qaControl.definition.rules.mandatory_files.checks[0].warnings(info);
        }).then(function(warns){
            var warn = warns.find(function(w){ return w.params && w.params[0] === 'eslint.config.cjs'; });
            expect(warn.fix.action).to.be('write');
            expect(warn.fix.content).to.contain('const tseslint = require("typescript-eslint");');
        });
    });
});

describe('qa-control rules with generated files', function(){
    var localBase = Path.join(__dirname, '..', 'local-test-generated-files');
    var tempDirs = [];
    afterEach(function(){
        tempDirs.forEach(function(tempDir){ fs.removeSync(tempDir); });
        tempDirs = [];
    });
    function testGenerated(opts){
        return function(){
            var check = qaControl.definition.rules[opts.rule].checks[0].warnings;
            var tempDir = Path.join(localBase, opts.name);
            tempDirs.push(tempDir);
            fs.removeSync(tempDir);
            fs.copySync(Path.join(__dirname, 'fixtures', 'typescript-project'), tempDir);
            fs.writeFileSync(Path.join(tempDir, '.gitignore'), opts.gitignore);
            if(opts.tsconfig) { fs.writeJsonSync(Path.join(tempDir, 'tsconfig.json'), opts.tsconfig); }
            Object.keys(opts.sources || {}).forEach(function(name){
                fs.writeFileSync(Path.join(tempDir, name), opts.sources[name]);
            });
            var packageJsonPath = Path.join(tempDir, 'package.json');
            fs.writeJsonSync(packageJsonPath, Object.assign(fs.readJsonSync(packageJsonPath), opts.packageJson));
            return qaControl.loadProject(tempDir).then(function(info){
                return check(info);
            }).then(function(warns){
                expect(stripScoring(warns)).to.eql(opts.expected);
            });
        };
    }
    it('a generated file (it is in the .gitignore) may not exist: its source is found in src', testGenerated({
        name:'generated-source-in-src', rule:'start_script', gitignore:'dist\n',
        packageJson:{scripts:{start:'node dist/one.js'}}, expected:[]
    }));
    it('a generated file without extension, as node accepts it, has a .ts source', testGenerated({
        name:'generated-without-extension', rule:'start_script', gitignore:'dist\n',
        packageJson:{scripts:{start:'node dist/one'}}, expected:[]
    }));
    it('the source of a generated file is found with the outDir and the rootDir of the tsconfig.json', testGenerated({
        name:'generated-source-by-tsconfig', rule:'start_script', gitignore:'build\n',
        tsconfig:{compilerOptions:{rootDir:'src', outDir:'build/js'}},
        packageJson:{scripts:{start:'node build/js/one.js'}}, expected:[]
    }));
    it('a generated file without source is reported', testGenerated({
        name:'generated-without-source', rule:'start_script', gitignore:'dist\n',
        packageJson:{scripts:{start:'node dist/two.js'}},
        expected:[{warning:'start_script_file_1_without_source', params:['dist/two.js']}]
    }));
    it('a file that is not in the .gitignore must exist', testGenerated({
        name:'not-ignored-must-exist', rule:'start_script', gitignore:'build\n',
        packageJson:{scripts:{start:'node dist/one.js'}},
        expected:[{warning:'start_script_file_1_not_found', params:['dist/one.js']}]
    }));
    it('a generated main may not exist: its source is found in src', testGenerated({
        name:'generated-main', rule:'main_file_exists', gitignore:'dist\n',
        packageJson:{main:'dist/one.js'}, expected:[]
    }));
    it('a generated main may have a .tsx source', testGenerated({
        name:'generated-main-from-tsx', rule:'main_file_exists', gitignore:'dist\n',
        sources:{'src/three.tsx':'export const three = 3;\n'},
        packageJson:{main:'dist/three.js'}, expected:[]
    }));
    it('a generated main without source is reported', testGenerated({
        name:'generated-main-without-source', rule:'main_file_exists', gitignore:'dist\n',
        packageJson:{main:'dist/two.js'},
        expected:[{warning:'packagejson_main_file_1_does_not_exists', params:['dist/two.js']}]
    }));
    it('a generated folder in "files" may not exist: its source is the src folder', testGenerated({
        name:'generated-files-folder', rule:'files_in_package_json', gitignore:'dist\n',
        packageJson:{files:['dist']}, expected:[]
    }));
    it('a generated folder in "files" with outDir in the tsconfig.json has the rootDir as source', testGenerated({
        name:'generated-files-folder-by-tsconfig', rule:'files_in_package_json', gitignore:'build\n',
        tsconfig:{compilerOptions:{rootDir:'src', outDir:'build'}},
        packageJson:{files:['build']}, expected:[]
    }));
    it('a generated file in "files" without source makes the section invalid', testGenerated({
        name:'generated-files-without-source', rule:'files_in_package_json', gitignore:'lib\n',
        packageJson:{files:['lib/two.js']}, expected:[{warning:'invalid_files_section_in_package_json'}]
    }));
});

describe('qa-control --codes and --add-to-silenced', function(){
    var localBase = Path.join(__dirname, '..', 'local-test-fix-mode');
    function prepare(name, base){
        var tempDir = Path.join(localBase, name);
        fs.removeSync(tempDir);
        fs.copySync(Path.join(__dirname, 'fixtures', base), tempDir);
        return tempDir;
    }
    describe('--codes', function(){
        afterEach(function(){ qaControl.codes = false; });
        it('prefixes each warning with its internal code', function(){
            qaControl.codes = true;
            qaControl.verbose = false;
            return qaControl.stringizeWarnings([
                {warning:'no_package_json'},
                {warning:'lack_of_mandatory_file_1', params:['LICENSE']}
            ], 'es').then(function(str){
                expect(str).to.eql(
                    'no_package_json: falta el archivo package.json\n'+
                    'lack_of_mandatory_file_1: falta el archivo obligatorio "LICENSE"\n'
                );
            });
        });
        it('does not prefix codes when the flag is off', function(){
            qaControl.codes = false;
            qaControl.verbose = false;
            return qaControl.stringizeWarnings([{warning:'no_package_json'}], 'es').then(function(str){
                expect(str).to.eql('falta el archivo package.json\n');
            });
        });
    });
    describe('a silenced warning does not trigger cant_continue (#root-fix)', function(){
        it('continues past an early warning when it is silenced and reaches later rules', function(){
            return qaControl.loadProject('test/fixtures/stable-project-v0.3.0').then(function(info){
                var clone = cloneProject(info);
                delete clone.files['LICENSE'];                        // warning temprano
                clone.packageJson.dependencies['lodash'] = '4.17.1';  // warning tardío
                clone.packageJson['qa-control'].silenced = ['lack_of_node_modules', 'lack_of_mandatory_file_1'];
                return qaControl.controlInfo(clone);
            }).then(function(warns){
                expect(stripNotices(stripScoring(warns))).to.eql([
                    {warning:'non_recomended_dependency_1_in_package_json', params:['lodash']}
                ]);
            });
        });
        it('an entry with params silences only the warnings with those params', function(){
            return qaControl.loadProject('test/fixtures/stable-project-v0.3.0').then(function(info){
                var clone = cloneProject(info);
                delete clone.files['LICENSE'];
                clone.packageJson.dependencies['lodash'] = '4.17.1';
                clone.packageJson['qa-control'].silenced = [['lack_of_mandatory_file_1', 'README.md']];
                return qaControl.controlInfo(clone);
            }).then(function(warns){
                expect(stripNotices(stripScoring(warns))).to.eql([
                    {warning:'lack_of_mandatory_file_1', params:['LICENSE']},
                    WARNING_CANT_CONTINUE
                ]);
            });
        });
        it('still aborts with cant_continue when the early warning is active', function(){
            return qaControl.loadProject('test/fixtures/stable-project-v0.3.0').then(function(info){
                var clone = cloneProject(info);
                delete clone.files['LICENSE'];
                clone.packageJson.dependencies['lodash'] = '4.17.1';
                return qaControl.controlInfo(clone);
            }).then(function(warns){
                expect(stripNotices(stripScoring(warns))).to.eql([
                    {warning:'lack_of_mandatory_file_1', params:['LICENSE']},
                    WARNING_CANT_CONTINUE
                ]);
            });
        });
    });
    describe('cucardas when repo name differs from package name (#cucardas)', function(){
        it('flags only the repo-name badges when invalid_repository is silenced (no eclipsing)', function(){
            return qaControl.loadProject('./test/fixtures/stable-project').then(function(info){
                var clone = cloneProject(info);
                clone.packageJson.repository = 'codenautas/otro-nombre';      // repo-name != name (a propósito)
                clone.packageJson['qa-control'].silenced = ['lack_of_node_modules', 'invalid_repository_section_in_package_json'];
                return qaControl.controlInfo(clone);
            }).then(function(warns){
                // las cucardas de github/coveralls/appveyor usan el repo-name y quedan mal;
                // las de npm (npm-version, downloads) usan el name y siguen bien
                expect(stripNotices(stripScoring(warns))).to.eql([
                    {warning:'wrong_format_in_cucarda_1', params:['linux']},
                    {warning:'wrong_format_in_cucarda_1', params:['windows']},
                    {warning:'wrong_format_in_cucarda_1', params:['coverage']},
                    {warning:'wrong_format_in_cucarda_1', params:['qa-control']}
                ]);
            });
        });
        it('eclipses cucardas when invalid_repository is active', function(){
            return qaControl.loadProject('./test/fixtures/stable-project').then(function(info){
                var clone = cloneProject(info);
                clone.packageJson.repository = 'codenautas/otro-nombre';
                return qaControl.controlInfo(clone);
            }).then(function(warns){
                expect(stripNotices(stripScoring(warns))).to.eql([
                    {warning:'invalid_repository_section_in_package_json'},
                    WARNING_CANT_CONTINUE
                ]);
            });
        });
    });
    describe('--add-to-silenced', function(){
        it('adds active warnings with their params to qa-control.silenced creating the array', function(){
            var tempDir = prepare('add-to-silenced-lodash', 'stable-project-v0.3.0');
            var pkgPath = Path.join(tempDir, 'package.json');
            var pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
            pkg.dependencies['lodash'] = '4.17.1';
            delete pkg['qa-control'].silenced;
            fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
            return qaControl.controlProject(tempDir, {addToSilenced:true}).then(function(){
                var after = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
                expect(after['qa-control'].silenced).to.eql(['lack_of_node_modules', ['non_recomended_dependency_1_in_package_json', 'lodash']]);
                // una corrida normal posterior ya no debe reportar el warning silenciado
                return qaControl.controlProject(tempDir, {});
            }).then(function(warns){
                var remaining = warns.filter(function(w){ return w.warning === 'non_recomended_dependency_1_in_package_json'; });
                expect(remaining).to.eql([]);
            });
        });
        it('excludes the cant_continue and bailing meta warnings', function(){
            var tempDir = prepare('add-to-silenced-meta', 'stable-project-v0.3.0');
            fs.removeSync(Path.join(tempDir, 'LICENSE'));
            return qaControl.controlProject(tempDir, {addToSilenced:true}).then(function(){
                var silenced = JSON.parse(fs.readFileSync(Path.join(tempDir, 'package.json'), 'utf8'))['qa-control'].silenced || [];
                expect(silenced.map(function(entry){ return JSON.stringify(entry); })).to.contain(JSON.stringify(['lack_of_mandatory_file_1', 'LICENSE']));
                expect(silenced.indexOf('cant_continue')).to.be(-1);
                expect(silenced.indexOf('bailing_could_be_more')).to.be(-1);
            });
        });
    });
    describe('--fix adds the qa-control section', function(){
        function prepareWithoutSection(name){
            var tempDir = prepare(name, 'stable-project-v0.3.0');
            var pkgPath = Path.join(tempDir, 'package.json');
            var pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
            delete pkg['qa-control'];
            fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
            return tempDir;
        }
        it('creates the section with the mandatory defaults', function(){
            var tempDir = prepareWithoutSection('fixes-missing-qa-control-section');
            var pkgPath = Path.join(tempDir, 'package.json');
            return qaControl.controlProject(tempDir, {fix:true}).then(function(){
                var qac = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))['qa-control'];
                expect(qac['run-in']).to.eql('server');
                expect(qac.type).to.eql('lib');
                // package-version es obsoleta: no se escribe
                expect('package-version' in qac).to.be(false);
            });
        });
        it('does not abort anymore, so later rules are reached', function(){
            var tempDir = prepareWithoutSection('fixes-section-reaches-later-rules');
            fs.removeSync(Path.join(tempDir, 'LICENSE'));
            return qaControl.controlProject(tempDir, {fix:true}).then(function(warns){
                var codes = warns.map(function(w){ return w.warning; });
                expect(codes.indexOf('no_qa_control_section_in_codenautas_project')).to.be(-1);
                expect(codes).to.contain('lack_of_mandatory_file_1');
            });
        });
        it('keeps reporting the warning when --fix is off', function(){
            var tempDir = prepareWithoutSection('reports-missing-qa-control-section');
            var pkgPath = Path.join(tempDir, 'package.json');
            var before = fs.readFileSync(pkgPath, 'utf8');
            return qaControl.controlProject(tempDir, {}).then(function(warns){
                var codes = warns.map(function(w){ return w.warning; });
                // el fixture menciona a codenautas, por eso la variante del warning
                expect(codes).to.contain('no_qa_control_section_in_codenautas_project');
                expect(fs.readFileSync(pkgPath, 'utf8')).to.eql(before);
            });
        });
    });
});
