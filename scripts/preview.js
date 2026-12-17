import { readFileSync, writeFileSync } from 'node:fs'
const read = (path) => readFileSync(path, 'utf8')
const template = read('dist/index.html')
const js = read('dist' + template.match(/src="(\/assets\/[^"]+\.js)"/)[1])
const css = read('dist' + template.match(/href="(\/assets\/[^"]+\.css)"/)[1])
const licenses = ['react', 'react-dom', 'scheduler']
  .map((n) => n + '\n' + read('node_modules/' + n + '/LICENSE'))
  .join('\n\n')
const html = template
  .replace(/<script type="module"[^>]+><\/script>/, '<meta name="practice-only" content="true">')
  .replace(/<link rel="stylesheet"[^>]+>/, () => '<style>' + css + '</style>')
  .replace('</body>', () => '<script>' + js.replace(/<\/script/gi, '<\\/script') + '</script></body>')
  .replace('</html>', () => '</html>\n<!--\n' + licenses.replaceAll('--', '- -') + '\n-->')
writeFileSync('DivineRoute-Preview.html', html)
writeFileSync('THIRD-PARTY.txt', licenses)
