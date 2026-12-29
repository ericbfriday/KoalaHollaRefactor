// Generated on 2017-12-18 using generator-angular-fullstack 4.2.3
'use strict';

import _ from 'lodash';
import del from 'del';
import fs from 'fs';
import gulp from 'gulp';
import ghpages from 'gh-pages';
import path from 'path';
import through2 from 'through2';
import gulpLoadPlugins from 'gulp-load-plugins';
import http from 'http';
import {execFileSync, spawn} from 'child_process';
import open from 'open';
import lazypipe from 'lazypipe';
import nodemon from 'nodemon';
import {Server as KarmaServer} from 'karma';
import webpack from 'webpack';
import webpackStream from 'webpack-stream';
import makeWebpackConfig from './webpack.make';

// gulp only transpiles this file, but the tasks also load server/config and karma.conf.js
require('@babel/register')({});

var plugins = gulpLoadPlugins({
    rename: {
        'gulp-eslint-new': 'eslint',
        'gulp-rev-rewrite': 'revRewrite'
    }
});
var config;

const clientPath = 'client';
const serverPath = 'server';
const paths = {
    client: {
        assets: `${clientPath}/assets/**/*`,
        images: `${clientPath}/assets/images/**/*`,
        revManifest: `${clientPath}/assets/rev-manifest.json`,
        scripts: [
            `${clientPath}/**/!(*.spec|*.mock).js`
        ],
        styles: [`${clientPath}/{app,components}/**/*.css`],
        mainStyle: `${clientPath}/app/app.css`,
        views: `${clientPath}/{app,components}/**/*.html`,
        mainView: `${clientPath}/app.html`,
        test: [`${clientPath}/{app,components}/**/*.{spec,mock}.js`],
        e2e: ['e2e/**/*.spec.js']
    },
    server: {
        scripts: [
          `${serverPath}/**/!(*.spec|*.integration).js`,
          `!${serverPath}/config/local.env.sample.js`
        ],
        json: [`${serverPath}/**/*.json`],
        test: {
          integration: [`${serverPath}/**/*.integration.js`, 'mocha.global.js'],
          unit: [`${serverPath}/**/*.spec.js`, 'mocha.global.js']
        }
    },
    karma: 'karma.conf.js',
    dist: 'dist'
};

/********************
 * Helper functions
 ********************/

function onServerLog(log) {
    console.log(`[nodemon] ${log.message}`);
}

// Run tasks one after the other, and the tasks of a nested array in parallel
function runSequence(...tasks) {
    const cb = tasks.pop();
    gulp.series(tasks.map(task => Array.isArray(task) ? gulp.parallel(task) : task))(cb);
}

// Run a command line tool from node_modules
function runBin(name, args, cb) {
    spawn(process.execPath, [path.join('node_modules', name), ...args], {stdio: 'inherit'})
        .on('error', cb)
        .on('exit', code => cb(code ? new Error(`${name} exited with code ${code}`) : null));
}

function checkAppReady(cb) {
    var options = {
        host: 'localhost',
        port: config.port
    };
    http
        .get(options, () => cb(true))
        .on('error', () => cb(false));
}

// Call page until first success
function whenServerReady(cb) {
    var serverReady = false;
    var appReadyInterval = setInterval(() =>
        checkAppReady((ready) => {
            if (!ready || serverReady) {
                return;
            }
            clearInterval(appReadyInterval);
            serverReady = true;
            cb();
        }),
        100);
}

/********************
 * Reusable pipelines
 ********************/

let lintClientScripts = lazypipe()
    .pipe(plugins.eslint, `${clientPath}/.eslintrc`)
    .pipe(plugins.eslint.format);

const lintClientTestScripts = lazypipe()
    .pipe(plugins.eslint, {
        overrideConfigFile: `${clientPath}/.eslintrc`,
        overrideConfig: {
            env: {
                browser: true,
                es6: true,
                mocha: true
            }
        }
    })
    .pipe(plugins.eslint.format);

let lintServerScripts = lazypipe()
    .pipe(plugins.eslint, `${serverPath}/.eslintrc`)
    .pipe(plugins.eslint.format);

let lintServerTestScripts = lazypipe()
    .pipe(plugins.eslint, {
        overrideConfigFile: `${serverPath}/.eslintrc`,
        overrideConfig: {
            env: {
                node: true,
                es6: true,
                mocha: true
            }
        }
    })
    .pipe(plugins.eslint.format);

let transpileServer = lazypipe()
    .pipe(plugins.babel, {
        plugins: [
            '@babel/plugin-transform-runtime'
        ]
    });

const mochaArgs = ['--reporter', 'spec', '--timeout', '5000', '--require', './mocha.conf'];

function mocha(files, cb) {
    runBin('mocha/bin/mocha.js', [...mochaArgs, ...files], cb);
}

function mochaWithCoverage(files, cb) {
    runBin('nyc/bin/nyc.js', [
        '--all',
        '--include', `${serverPath}/**/*.js`,
        '--exclude', '**/*.{spec,integration}.js',
        '--exclude', `${serverPath}/config/local.env.sample.js`,
        '--temp-dir', 'coverage/.nyc_output',
        '--report-dir', 'coverage',
        '--reporter', 'lcov', '--reporter', 'json', '--reporter', 'text', '--reporter', 'text-summary',
        '--check-coverage', '--lines', '80', '--statements', '80', '--branches', '80', '--functions', '80',
        process.execPath, 'node_modules/mocha/bin/mocha.js', ...mochaArgs, ...files
    ], cb);
}

/********************
 * Env
 ********************/

gulp.task('env:all', cb => {
    let localConfig;
    try {
        localConfig = require(`./${serverPath}/config/local.env`);
    } catch (e) {
        localConfig = {};
    }
    plugins.env({
        vars: localConfig
    });
    cb();
});
gulp.task('env:test', cb => {
    plugins.env({
        vars: {NODE_ENV: 'test'}
    });
    cb();
});
gulp.task('env:prod', cb => {
    plugins.env({
        vars: {NODE_ENV: 'production'}
    });
    cb();
});

/********************
 * Tasks
 ********************/

gulp.task('inject', cb => {
    runSequence(['inject:css'], cb);
});

gulp.task('inject:css', () => {
    return gulp.src(paths.client.mainStyle)
        .pipe(plugins.inject(
            gulp.src(_.union(paths.client.styles, ['!' + paths.client.mainStyle]), {read: false})
                .pipe(plugins.sort()),
            {
                starttag: '/* inject:css */',
                endtag: '/* endinject */',
                transform: (filepath) => {
                    let newPath = filepath
                        .replace(`/${clientPath}/app/`, '')
                        .replace(`/${clientPath}/components/`, '../components/')
                        .replace(/_(.*).css/, (match, p1, offset, string) => p1);
                    return `@import '${newPath}';`;
                }
            }))
        .pipe(gulp.dest(`${clientPath}/app`));
});

gulp.task('webpack:dev', function() {
    const webpackDevConfig = makeWebpackConfig({ DEV: true });
    return gulp.src(`${clientPath}/app/app.js`)
        .pipe(plugins.plumber())
        .pipe(webpackStream(webpackDevConfig, webpack))
        .pipe(gulp.dest('.tmp'));
});

gulp.task('webpack:dist', function() {
    const webpackDistConfig = makeWebpackConfig({ BUILD: true });
    return gulp.src(`${clientPath}/app/app.js`)
        .pipe(webpackStream(webpackDistConfig, webpack))
        .on('error', (err) => {
          this.emit('end'); // Recover from errors
        })
        .pipe(gulp.dest(`${paths.dist}/client`));
});

gulp.task('webpack:test', function() {
    const webpackTestConfig = makeWebpackConfig({ TEST: true });
    return gulp.src(webpackTestConfig.entry.app)
        .pipe(webpackStream(webpackTestConfig, webpack))
        .pipe(gulp.dest('.tmp'));
});

gulp.task('webpack:e2e', function() {
    const webpackE2eConfig = makeWebpackConfig({ E2E: true });
    return gulp.src(`${clientPath}/app/app.js`)
        .pipe(webpackStream(webpackE2eConfig, webpack))
        .pipe(gulp.dest('.tmp'));
});

gulp.task('styles', () => {
    return gulp.src(paths.client.styles)
        .pipe(styles())
        .pipe(gulp.dest('.tmp/app'));
});

gulp.task('transpile:server', () => {
    return gulp.src(_.union(paths.server.scripts, paths.server.json), {sourcemaps: true})
        .pipe(transpileServer())
        .pipe(gulp.dest(`${paths.dist}/${serverPath}`, {sourcemaps: '.'}));
});

gulp.task('lint:scripts', cb => runSequence(['lint:scripts:client', 'lint:scripts:server'], cb));

gulp.task('lint:scripts:client', () => {
    return gulp.src(_.union(
        paths.client.scripts,
        _.map(paths.client.test, blob => '!' + blob)
    ))
        .pipe(lintClientScripts())
        .resume();
});

gulp.task('lint:scripts:server', () => {
    return gulp.src(_.union(paths.server.scripts, _.map(paths.server.test, blob => '!' + blob)))
        .pipe(lintServerScripts())
        .resume();
});

gulp.task('lint:scripts:clientTest', () => {
    return gulp.src(paths.client.test)
        .pipe(lintClientScripts())
        .resume();
});

gulp.task('lint:scripts:serverTest', () => {
    return gulp.src(paths.server.test)
        .pipe(lintServerTestScripts())
        .resume();
});

gulp.task('jscs', () => {
  return gulp.src(_.union(paths.client.scripts, paths.server.scripts))
      .pipe(plugins.jscs())
      .pipe(plugins.jscs.reporter());
});

gulp.task('clean:tmp', () => del(['.tmp/**/*'], {dot: true}));

gulp.task('start:client', cb => {
    whenServerReady(() => {
        open('http://localhost:' + config.browserSyncPort);
        cb();
    });
});

gulp.task('start:server', cb => {
    process.env.NODE_ENV = process.env.NODE_ENV || 'development';
    config = require(`./${serverPath}/config/environment`);
    nodemon(`-w ${serverPath} ${serverPath}`)
        .on('log', onServerLog);
    cb();
});

gulp.task('start:server:prod', cb => {
    process.env.NODE_ENV = process.env.NODE_ENV || 'production';
    config = require(`./${paths.dist}/${serverPath}/config/environment`);
    nodemon(`-w ${paths.dist}/${serverPath} ${paths.dist}/${serverPath}`)
        .on('log', onServerLog);
    cb();
});

gulp.task('start:server:debug', cb => {
    process.env.NODE_ENV = process.env.NODE_ENV || 'development';
    config = require(`./${serverPath}/config/environment`);
    // nodemon(`-w ${serverPath} --debug=5858 --debug-brk ${serverPath}`)
    nodemon(`-w ${serverPath} --inspect --debug-brk ${serverPath}`)
        .on('log', onServerLog);
    cb();
});

gulp.task('watch', cb => {
    var testFiles = _.union(paths.client.test, paths.server.test.unit, paths.server.test.integration);

    gulp.watch(_.union(paths.server.scripts, testFiles))
        .on('change', file => gulp.src(file)
            .pipe(plugins.plumber())
            .pipe(lintServerScripts())
            .resume());

    gulp.watch(_.union(paths.server.test.unit, paths.server.test.integration))
        .on('change', file => gulp.src(file)
            .pipe(plugins.plumber())
            .pipe(lintServerTestScripts())
            .resume());
    cb();
});

gulp.task('serve', cb => {
    runSequence(
        [
            'clean:tmp',
            'lint:scripts',
            'inject',
            'copy:fonts:dev',
            'env:all'
        ],
        // 'webpack:dev',
        ['start:server', 'start:client'],
        'watch',
        cb
    );
});

gulp.task('serve:debug', cb => {
    runSequence(
        [
            'clean:tmp',
            'lint:scripts',
            'inject',
            'copy:fonts:dev',
            'env:all'
        ],
        'webpack:dev',
        ['start:server:debug', 'start:client'],
        'watch',
        cb
    );
});

gulp.task('serve:dist', cb => {
    runSequence(
        'build',
        'env:all',
        'env:prod',
        ['start:server:prod', 'start:client'],
        cb);
});

gulp.task('test', cb => {
    return runSequence('test:server', 'test:client', cb);
});

gulp.task('test:server', cb => {
    runSequence(
        'env:all',
        'env:test',
        'mocha:unit',
        'mocha:integration',
        cb);
});

gulp.task('mocha:unit', cb => mocha(paths.server.test.unit, cb));

gulp.task('mocha:integration', cb => mocha(paths.server.test.integration, cb));

gulp.task('test:server:coverage', cb => {
  runSequence('env:all',
              'env:test',
              'coverage:unit',
              'coverage:integration',
              cb);
});

gulp.task('coverage:unit', cb => mochaWithCoverage(paths.server.test.unit, cb));

gulp.task('coverage:integration', cb => mochaWithCoverage(paths.server.test.integration, cb));

// Downloads the selenium webdriver
gulp.task('webdriver_update', cb => runBin('protractor/bin/webdriver-manager', ['update'], cb));

gulp.task('protractor', cb => runBin('protractor/bin/protractor', ['protractor.conf.js'], cb));

gulp.task('test:e2e', cb => {
    runSequence(
        ['webpack:e2e', 'env:all', 'env:test'],
        ['start:server', 'webdriver_update'],
        'protractor',
        err => {
            cb(err);
            process.exit(err ? 1 : 0);
        });
});

gulp.task('test:client', done => {
    new KarmaServer({
      configFile: `${__dirname}/${paths.karma}`,
      singleRun: true
    }, err => {
        done(err);
        process.exit(err);
    }).start();
});

/********************
 * Build
 ********************/

gulp.task('build', cb => {
    runSequence(
        [
            'clean:dist',
            'clean:tmp'
        ],
        'inject',
        'transpile:server',
        [
            'build:images'
        ],
        [
            'copy:extras',
            'copy:assets',
            'copy:fonts:dist',
            'copy:server',
            'webpack:dist'
        ],
        'revReplaceWebpack',
        cb);
});

gulp.task('clean:dist', () => del([`${paths.dist}/!(.git*|.openshift|Procfile)**`], {dot: true}));

gulp.task('build:images', () => {
    return gulp.src(paths.client.images, {encoding: false})
        .pipe(plugins.rev())
        .pipe(gulp.dest(`${paths.dist}/${clientPath}/assets/images`))
        .pipe(plugins.rev.manifest(`${paths.dist}/${paths.client.revManifest}`, {
            base: `${paths.dist}/${clientPath}/assets`,
            merge: true
        }))
        .pipe(gulp.dest(`${paths.dist}/${clientPath}/assets`));
});

gulp.task('revReplaceWebpack', function() {
    return gulp.src('dist/client/app.*.js')
        .pipe(plugins.revRewrite({manifest: fs.readFileSync(`${paths.dist}/${paths.client.revManifest}`)}))
        .pipe(gulp.dest('dist/client'));
});

gulp.task('copy:extras', () => {
    return gulp.src([
        `${clientPath}/favicon.ico`,
        `${clientPath}/robots.txt`,
        `${clientPath}/.htaccess`
    ], { dot: true, encoding: false })
        .pipe(gulp.dest(`${paths.dist}/${clientPath}`));
});

/**
 * turns 'bootstrap/fonts/font.woff' into 'bootstrap/font.woff'
 */
function flatten() {
    return through2.obj(function(file, enc, next) {
        if(!file.isDirectory()) {
            try {
                let dir = path.dirname(file.relative).split(path.sep)[0];
                let fileName = path.normalize(path.basename(file.path));
                file.path = path.join(file.base, path.join(dir, fileName));
                this.push(file);
            } catch(e) {
                this.emit('error', new Error(e));
            }
        }
        next();
    });
}
gulp.task('copy:fonts:dev', () => {
    return gulp.src('node_modules/{bootstrap,font-awesome}/fonts/*', {encoding: false})
        .pipe(flatten())
        .pipe(gulp.dest(`${clientPath}/assets/fonts`));
});
gulp.task('copy:fonts:dist', () => {
    return gulp.src('node_modules/{bootstrap,font-awesome}/fonts/*', {encoding: false})
        .pipe(flatten())
        .pipe(gulp.dest(`${paths.dist}/${clientPath}/assets/fonts`));
});

gulp.task('copy:assets', () => {
    return gulp.src([paths.client.assets, '!' + paths.client.images], {encoding: false})
        .pipe(gulp.dest(`${paths.dist}/${clientPath}/assets`));
});

gulp.task('copy:server', () => {
    return gulp.src([
        'package.json'
    ])
        .pipe(gulp.dest(paths.dist));
});

/********************
 * Deployment
 ********************/

// Commit the built app to the master branch of a git remote and push it
function buildcontrol(remote, cb) {
    const git = (cwd, ...args) => execFileSync('git', args, {cwd, encoding: 'utf8'}).trim();

    ghpages.publish(paths.dist, {
        repo: git(paths.dist, 'remote', 'get-url', remote),
        branch: 'master',
        src: ['**/*', '!**/.git/**'],
        dotfiles: true,
        message: `Built koala-holla-refactor from commit ${git('.', 'rev-parse', '--short', 'HEAD')}`
            + ` on branch ${git('.', 'rev-parse', '--abbrev-ref', 'HEAD')}`
    }, cb);
}

gulp.task('buildcontrol:heroku', cb => buildcontrol('heroku', cb));
gulp.task('buildcontrol:openshift', cb => buildcontrol('openshift', cb));
