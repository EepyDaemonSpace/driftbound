class_name EventCard
extends Control
## The challenge at hand (GDD version 2, 7.1). Near its start: the four medals and their marks. During a run: one large
## number, the medal to go for, and a bar in four parts, one for each medal. After it: what was won.

const SIZE := Vector2(400, 176)
const HEAD := 42.0
const FROM := 28.0
const TO := 376.0
## Height of a line of small words.
const LINE := 24.0

var title := ""
## Small words at the right of the title.
var corner := ""
## The large number; without one the card shows every medal and its mark.
var value := ""
## Beside the large number: the medal meant, "" for none, with two lines.
var tier := ""
var goal := ""
var goal_small := ""
var line := ""
var hint := "":
	set(words):
		if words != hint:
			hint = words
			_hints = Look.lines(words, Look.SMALL, TO - FROM + 5.0)
			size.y = SIZE.y + LINE * maxi(0, _hints.size() - 1)
## The marks in the challenge's own unit, bronze first.
var marks: Array[String] = []
## The best medal held, which the four medals show.
var held := ""
## How far along the bar, 0 to 1; each medal takes a quarter.
var filled := 0.0
## How far the run has come, 0 to 1, or below 0 when there is none.
var share := -1.0
var solid := false

var _hints := PackedStringArray()


func _init() -> void:
	size = SIZE
	custom_minimum_size = SIZE
	texture_filter = TEXTURE_FILTER_LINEAR_WITH_MIPMAPS


func _process(_dt: float) -> void:
	queue_redraw()


## How far along the bar a result stands. Results between two marks stand between their medals.
static func along(c: Challenge, result: float) -> float:
	var last := 0.0
	if c.low_wins:
		last = c.tiers.bronze * 1.25
		if result <= c.tiers.elite:
			return 1.0
	for k in 4:
		var mark: float = c.tiers[Challenge.TIERS[k]]
		if not c.reaches(result, mark):
			return clampf((k + (result - last) / (mark - last)) / 4.0, 0.0, 1.0)
		last = mark
	return 1.0


## How much of the bar a time trial still has: each part empties in the time its medal is the best within reach.
static func left(c: Challenge, time: float) -> float:
	var better := 0.0
	for k in range(3, -1, -1):
		var mark: float = c.tiers[Challenge.TIERS[k]]
		if time <= mark:
			return (k + (mark - time) / (mark - better)) / 4.0
		better = mark
	return 0.0


func _draw() -> void:
	var high := size.y if hint else SIZE.y - 28.0
	draw_style_box(Look.solid() if solid else Look.slant(Look.INK), Rect2(0, 0, SIZE.x, high))
	if not solid:
		draw_style_box(Look.slant(Color(0, 0, 0, 0.35)), Rect2((high - HEAD) * Look.LEAN * 0.3, 0, SIZE.x, HEAD))
	Look.words(self, title, Vector2(FROM, 31), Look.TEXT, Look.CREAM, 700)
	Look.words(self, corner, Vector2(TO, 30), Look.SMALL, Look.QUIET, 400, 1.0)
	# The way to the finish runs under the title.
	if share >= 0.0:
		var at := lerpf(FROM, TO, clampf(share, 0.0, 1.0))
		draw_rect(Rect2(FROM, HEAD - 2.0, TO - FROM, 4), Color(1, 1, 1, 0.22))
		draw_rect(Rect2(FROM, HEAD - 2.0, at - FROM, 4), Look.AMBER)
		draw_colored_polygon(PackedVector2Array([Vector2(at + 8, HEAD), Vector2(at - 5, HEAD - 8), Vector2(at - 5, HEAD + 8)]), Look.AMBER)
	if value:
		_draw_run()
	else:
		_draw_marks()
	for k in _hints.size():
		Look.words(self, _hints[k], Vector2(FROM - 5.0, SIZE.y - 12.0 + LINE * k), Look.SMALL, Look.QUIET)


func _draw_marks() -> void:
	Look.words(self, line, Vector2(FROM, 68), Look.SMALL, Look.CREAM)
	for k in marks.size():
		var name_of := Challenge.TIERS[k]
		var x := FROM + (TO - FROM) * (k + 0.5) / 4.0 - 4.0
		Look.medal(self, Vector2(x, 98), 21.0, name_of, Challenge.TIERS.find(held) >= k)
		Look.words(self, marks[k], Vector2(x, 140), Look.SMALL, Look.CREAM, 700, 0.5)


func _draw_run() -> void:
	Look.words(self, value, Vector2(FROM, 101), Look.BIG, Look.CREAM, 700, 0.0, true)
	var right := TO
	if tier:
		Look.medal(self, Vector2(TO - 26.0, 82), 28.0, tier, true)
		right -= 62.0
	Look.words(self, goal_small, Vector2(right, 74), Look.SMALL, Look.QUIET, 400, 1.0)
	Look.words(self, goal, Vector2(right, 102), Look.TEXT, Look.CREAM, 700, 1.0)
	Look.words(self, line, Vector2(right, 90), Look.SMALL, Look.CREAM, 400, 1.0)
	var wide := (TO - FROM - 18.0) / 4.0
	for k in 4:
		var box := Rect2(FROM + k * (wide + 6.0), 122, wide, 9)
		var color: Color = Look.TIERS[Challenge.TIERS[k]]
		draw_rect(box, Color(color, 0.28))
		draw_rect(Rect2(box.position, Vector2(wide * clampf(filled * 4.0 - k, 0.0, 1.0), 9)), color)
