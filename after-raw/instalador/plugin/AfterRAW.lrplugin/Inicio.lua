--[[ Se corre cuando abre Lightroom (LrInitPlugin en Info.lua).
Unos segundos despues de abrir, mira en afterraw.app si hay una version nueva y, si la hay, pregunta:
«Hay una actualización de After RAW. ¿Deseás instalarla?»  Aceptar / Después.
Sin internet o con cualquier problema no muestra nada.
]]
local LrTasks = import 'LrTasks'

LrTasks.startAsyncTask(function()
	LrTasks.sleep(6) -- que Lightroom termine de abrir antes de mostrar nada
	local Cuenta = require 'Cuenta'
	LrTasks.pcall(Cuenta.avisarVersion, true)
end)
