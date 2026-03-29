const path = require('path');
const CopyPlugin = require('copy-webpack-plugin');
const TerserPlugin = require('terser-webpack-plugin');

module.exports = {
  mode: 'production',
  entry: './src/index.ts',
  target: 'node',
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        use: 'ts-loader',
        exclude: /node_modules/,
      },
      // Ignore native .node binaries
      {
        test: /\.node$/,
        use: 'node-loader',
      },
    ],
  },
  resolve: {
    extensions: ['.tsx', '.ts', '.js'],
    alias: {
      'api/types': path.resolve(__dirname, 'api/types.ts'),
      'api': path.resolve(__dirname, 'api/index.ts'),
    },
  },
  output: {
    filename: 'index.js',
    path: path.resolve(__dirname, 'dist'),
    libraryTarget: 'commonjs2',
  },
  optimization: {
    minimize: true,
    minimizer: [new TerserPlugin({ extractComments: false })],
  },
  plugins: [
    new CopyPlugin({
      patterns: [
        { from: 'src/ui', to: 'ui' },
        { from: 'src/embedder-worker.js', to: 'embedder-worker.js' },
        { from: 'plugin.config.json', to: 'plugin.config.json' },
        {
          from: 'manifest.json',
          to: 'manifest.json',
          transform: (content) => Buffer.from(content.toString('utf8'), 'utf8'),
        },
      ],
    }),
  ],
  externals: {
    'better-sqlite3': 'commonjs better-sqlite3',
    'sqlite-vec': 'commonjs sqlite-vec',
    // Ignore all onnxruntime variants — WASM is bundled inside transformers.js
    'onnxruntime-node': 'commonjs onnxruntime-node',
    'onnxruntime-web': 'commonjs onnxruntime-web',
    'sharp': 'commonjs sharp',
  },
};
