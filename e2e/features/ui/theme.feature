@smoke @flow:theme
Feature: Theme switching

  The claims desk opens in dark mode and remembers the advisor's choice.

  Scenario: Advisor switches from dark to light and keeps the choice
    Given I am on the login page
    Then the page uses the dark theme
    When I choose the "Light" theme
    Then the page uses the light theme
    When I reload the page
    Then the page uses the light theme
