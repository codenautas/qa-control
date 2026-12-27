// fs-promise es un paquete legacy con declaraciones de TypeScript incompletas
declare module 'fs-extra';

/** cómo reparar un warning. Lo arma la detección con lo que ya leyó/calculó y lo aplica applyFixes. */
type WarningFix =
    {action:'copy', from:string, to:string} |
    {action:'write', path:string, content:string, updateFile?:string} |
    {action:'delete', path:string};

interface Warning {
    warning: string;
    params?: string[];
    scoring?: Record<string, number>;
    /** no enumerable (ver qaControl.withFix): no participa de comparaciones ni serializaciones del warning */
    fix?: WarningFix;
}

interface FileInfo {
    content?: string;
}

/** un código de warning (lo silencia siempre) o [código, param1, ...] (solo si coinciden los primeros parámetros) */
type SilencedEntry = string | string[];

interface QAControlSection {
    purpose?: string;
    'test-appveyor'?: boolean;
    'run-in'?: string;
    type?: string;
    coverage?: number;
    silenced?: SilencedEntry[];
    profile?: 'minimum'|'default';
    multilang?: string;
    /** el documento principal del proyecto (por defecto el de la definición: LEEME.md) */
    fileNameMainDoc?: string;
    /** un objeto equivale a "all" con los valores indicados sobrescritos en las secciones "with:" de los workflows */
    gha?: 'skip'|'all'|Record<string, string|number|boolean>
    sonar?: boolean;
    /** opciones de publicación. "private-source": el fuente es privado pero el paquete se publica igual */
    publish?: { 'private-source'?: boolean };
}

interface PackageJson {
    name: string;
    version: string;
    private?: boolean;
    main?: string;
    repository?: string | { url: string };
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    files?: string[];
    'qa-control'?: QAControlSection;
    jshintConfig?: Record<string, unknown>;
    eslintConfig?: Record<string, unknown>;
    scripts?: Record<string, string>;
}

interface ProjectInfo {
    projectDir: string;
    files: Record<string, FileInfo>;
    packageJson: PackageJson;
    /** los paths que controlan las reglas (definition.pathsToCheck) que existen: archivo o carpeta */
    existingPaths: Record<string, 'file' | 'directory'>;
    scoring?: boolean;
    couldBail?: boolean;
    warningCount?: number;
}

interface QAOptions{
    scoring?: boolean
    bail?: boolean
}

interface QACheck {
    warnings: (info: ProjectInfo) => Warning[] | Promise<Warning[]>;
}

interface QARule {
    checks: QACheck[];
    couldBail?: boolean;
    eclipsers?: string[];
    /** sus warnings no cuentan para cant_continue: la regla no depende de las demás ni las corta */
    independent?: true;
    mandatory?: boolean;
    mustAbort?: true;
}

interface QAFile {
    mandatory?: boolean;
    mandatoryLines?: string[];
    presentIf?: (packageJson: PackageJson) => boolean;
    group?: string;
    /** true: se copia desde bin/init-template/<nombre del archivo>. string: ruta del template relativa a la raíz de qa-control. */
    fixTemplate?: boolean|string;
}

interface QASection {
    mandatory?: boolean;
    values: Record<string, object>;
}

interface QACucarda {
    mandatory?: boolean;
    forbidden?: boolean;
    check?: (packageJson: PackageJson) => boolean | number | undefined | string;
    md?: string;
    imgExample?: string;
    docDescription?: string;
    hideInManual?: boolean;
}

interface QADefinition {
    pathsToCheck: (info: ProjectInfo) => string[];
    fileNameMainDoc: string;
    sections: Record<string, QASection>;
    files: Record<string, QAFile>;
    cucardas: Record<string, QACucarda>;
    customs: Record<string, {detect:string|RegExp, match:string|RegExp}>;
    eslint_options: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    rules: Record<string, QARule>;
}

interface Fixture {
    base: string;
    test?: string;
    title?: string;
    options?:{scoring?:boolean, bail?:boolean};
    skipped?: boolean;
    notices?: boolean;
    expectedParams?: string[];
    change: (info: any) => void; // eslint-disable-line @typescript-eslint/no-explicit-any
    expected?: Warning[];
    scoring?: boolean;
}
