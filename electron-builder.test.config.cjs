const { build } = require('./package.json')

// A separate app that can run next to the installed Dayplan: own identity, data folder, and output folder.
module.exports = {
  ...build,
  appId: 'com.muhammadzain.dayplan.test',
  productName: 'Dayplan Test',
  directories: { ...build.directories, output: 'release-test' },
  extraMetadata: { name: 'dayplan-test', dayplanVariant: 'test' },
}
