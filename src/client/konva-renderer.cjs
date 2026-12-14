// Each react-konva initializes its reconciler on import. Only evaluate the
// one matching the React instance supplied by the Harness module loader.
module.exports = require('react').version.startsWith('19.')
  ? require('react-konva-19')
  : require('react-konva')
