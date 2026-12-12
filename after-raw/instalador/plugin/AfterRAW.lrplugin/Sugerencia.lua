--[[ Extras de plugin > Enviar una sugerencia
Abre afterraw.app/sugerencias en el navegador: ahí el usuario escribe su idea o problema y le llega al dueño.
]]
local LrHttp = import 'LrHttp'

LrHttp.openUrlInBrowser('https://afterraw.app/sugerencias?de=plugin')
