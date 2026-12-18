--[[ Ganchos opcionales para ver desde afuera lo que hace "Todo en un clic" (los usa Puente.lua, la ventana
en modo noche). Si nadie los pone, TodoNucleo.lua anda exactamente igual que antes.
Ganchos.progreso(tipo, ...): tipo 'titulo' | 'caption' | 'portion' (hecho, total) | 'indeterminado' | 'fin'
Ganchos.confirmar(resumen): si esta puesto, TodoNucleo NO abre su dialogo gris: le pasa el resumen (conteos por
  nivel de los deslizadores, casillas, ajuste final, notas) y espera lo que eligio el usuario en la ventana.
  Devuelve una tabla con las casillas/niveles/ajusteFinal para "Hacer todo", o nil para cancelar (nunca aplica sola).
]]
local LrProgressScope = import 'LrProgressScope'

local Ganchos = {}

-- LrProgressScope de siempre; si hay gancho, además le avisa cada cambio
function Ganchos.progresoScope(args)
	local real = LrProgressScope(args)
	if not Ganchos.progreso then return real end
	pcall(Ganchos.progreso, 'titulo', args.title)
	local avisos = { setCaption = 'caption', setPortionComplete = 'portion', setIndeterminate = 'indeterminado', done = 'fin' }
	return setmetatable({}, { __index = function(_, clave)
		local v = real[clave]
		if type(v) ~= 'function' then return v end
		return function(_, ...)
			if avisos[clave] and Ganchos.progreso then pcall(Ganchos.progreso, avisos[clave], ...) end
			return v(real, ...)
		end
	end })
end

return Ganchos
